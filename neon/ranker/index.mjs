import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000
});

const NORMALIZE = (column) =>
  "lower(regexp_replace(regexp_replace(split_part(trim(" + column + "), '#', 1), '^https?://(www\\.)?', ''), '/+$', ''))";

async function refreshPageAuthority() {
  const client = await pool.connect();
  const iterations = 10;
  const damping = 0.85;

  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout = '12min'");
    await client.query("SET LOCAL work_mem = '128MB'");

    const pageUrl = NORMALIZE("url");
    const linkUrl = NORMALIZE("link.raw_url");

    await client.query(`
      CREATE TEMP TABLE rank_node_keys ON COMMIT DROP AS
      WITH normalized AS (
        SELECT id, url, ${pageUrl} AS normalized_url
        FROM crawled_pages
        WHERE status = 'ok' AND url IS NOT NULL
      )
      SELECT DISTINCT ON (normalized_url) id, normalized_url
      FROM normalized
      WHERE normalized_url <> ''
      ORDER BY normalized_url,
        CASE WHEN url ILIKE 'https://%' THEN 0 ELSE 1 END,
        CASE WHEN url ILIKE 'https://www.%' THEN 0 ELSE 1 END,
        id
    `);

    await client.query("CREATE UNIQUE INDEX rank_node_keys_url_idx ON rank_node_keys(normalized_url)");
    await client.query("CREATE UNIQUE INDEX rank_node_keys_id_idx ON rank_node_keys(id)");

    await client.query(`
      CREATE TEMP TABLE rank_node_map ON COMMIT DROP AS
      SELECT page.id AS page_id, node.id AS node_id
      FROM crawled_pages page
      JOIN rank_node_keys node ON node.normalized_url = ${pageUrl.replaceAll("url", "page.url")}
      WHERE page.status = 'ok'
    `);
    await client.query("CREATE INDEX rank_node_map_page_idx ON rank_node_map(page_id)");
    await client.query("CREATE INDEX rank_node_map_node_idx ON rank_node_map(node_id)");

    await client.query(`
      CREATE TEMP TABLE rank_edges ON COMMIT DROP AS
      SELECT DISTINCT source_map.node_id AS source_id, target.id AS target_id
      FROM crawled_pages source_page
      JOIN rank_node_map source_map ON source_map.page_id = source_page.id
      CROSS JOIN LATERAL unnest(COALESCE(source_page.outbound_links, ARRAY[]::text[])) AS link(raw_url)
      JOIN rank_node_keys target ON target.normalized_url = ${linkUrl}
      WHERE source_page.status = 'ok'
        AND source_map.node_id <> target.id
        AND target.normalized_url <> 'gmpg.org/xfn/11'
    `);

    await client.query("CREATE INDEX rank_edges_target_idx ON rank_edges(target_id)");
    await client.query("CREATE INDEX rank_edges_source_idx ON rank_edges(source_id)");
    await client.query("ANALYZE rank_edges");

    await client.query(`
      CREATE TEMP TABLE rank_outdegree ON COMMIT DROP AS
      SELECT source_id, COUNT(*)::double precision AS out_degree
      FROM rank_edges
      GROUP BY source_id
    `);
    await client.query("CREATE UNIQUE INDEX rank_outdegree_source_idx ON rank_outdegree(source_id)");

    await client.query(`
      CREATE TEMP TABLE rank_values (
        id bigint PRIMARY KEY,
        score double precision NOT NULL
      ) ON COMMIT DROP
    `);
    await client.query(`
      CREATE TEMP TABLE rank_next (
        id bigint PRIMARY KEY,
        score double precision NOT NULL
      ) ON COMMIT DROP
    `);

    const nodeCountResult = await client.query("SELECT COUNT(*)::integer AS count FROM rank_node_keys");
    const nodeCount = Number(nodeCountResult.rows[0]?.count || 0);
    if (!nodeCount) throw new Error("No eligible crawl pages were found");

    await client.query(
      "INSERT INTO rank_values(id, score) SELECT id, 1.0 / $1 FROM rank_node_keys",
      [nodeCount]
    );

    for (let i = 0; i < iterations; i++) {
      const danglingResult = await client.query(`
        SELECT COALESCE(SUM(values.score), 0)::double precision AS score
        FROM rank_values values
        LEFT JOIN rank_outdegree degree ON degree.source_id = values.id
        WHERE degree.source_id IS NULL
      `);
      const danglingScore = Number(danglingResult.rows[0]?.score || 0);

      await client.query("TRUNCATE rank_next");
      await client.query(`
        INSERT INTO rank_next(id, score)
        SELECT node.id,
          (($1::double precision + $2::double precision * $3::double precision) / $4::double precision)
          + $2 * COALESCE(SUM(
              CASE WHEN degree.out_degree > 0
                THEN source_rank.score / degree.out_degree
                ELSE 0
              END
            ), 0)
        FROM rank_node_keys node
        LEFT JOIN rank_edges edge ON edge.target_id = node.id
        LEFT JOIN rank_values source_rank ON source_rank.id = edge.source_id
        LEFT JOIN rank_outdegree degree ON degree.source_id = edge.source_id
        GROUP BY node.id
      `, [1 - damping, damping, danglingScore, nodeCount]);

      await client.query("TRUNCATE rank_values");
      await client.query("INSERT INTO rank_values(id, score) SELECT id, score FROM rank_next");
    }

    const counts = await client.query(`
      WITH incoming AS (
        SELECT target_id, COUNT(*)::integer AS inbound_count
        FROM rank_edges
        GROUP BY target_id
      ), maximum AS (
        SELECT NULLIF(MAX(score), 0) AS max_score
        FROM rank_values
      )
      UPDATE crawled_pages page
      SET page_rank = CASE
            WHEN maximum.max_score IS NULL THEN 0
            ELSE rank_values.score / maximum.max_score
          END,
          inbound_link_count = COALESCE(incoming.inbound_count, 0)
      FROM rank_node_map mapping
      LEFT JOIN rank_values ON rank_values.id = mapping.node_id
      LEFT JOIN incoming ON incoming.target_id = mapping.node_id
      CROSS JOIN maximum
      WHERE page.id = mapping.page_id
      RETURNING page.id
    `);

    const edgeCount = await client.query("SELECT COUNT(*)::bigint AS count FROM rank_edges");
    const topPages = await client.query(`
      SELECT page.url, page.title, page.inbound_link_count, ROUND(page.page_rank::numeric, 4) AS page_rank
      FROM crawled_pages page
      WHERE page.status = 'ok'
      ORDER BY page.page_rank DESC
      LIMIT 5
    `);

    await client.query("COMMIT");
    return {
      nodes: nodeCount,
      edges: Number(edgeCount.rows[0]?.count || 0),
      updatedPages: counts.rowCount || 0,
      iterations,
      topPages: topPages.rows
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== "/rank" || request.method !== "POST") {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    const invocationId = request.headers.get("x-neon-trigger-invocation-id");
    if (!invocationId) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    let delivery;
    try {
      delivery = await request.json();
    } catch {
      return Response.json({ error: "Invalid trigger delivery" }, { status: 400 });
    }

    if (
      delivery?.version !== 1 ||
      delivery?.invocation_id !== invocationId ||
      delivery?.trigger?.type !== "schedule"
    ) {
      return Response.json({ error: "Invalid trigger delivery" }, { status: 401 });
    }

    try {
      const result = await refreshPageAuthority();
      console.log("page authority refresh complete", JSON.stringify(result));
      return Response.json({ ok: true, ...result });
    } catch (error) {
      console.error("page authority refresh failed", error);
      return Response.json({ error: String(error?.message || error) }, { status: 500 });
    }
  }
};
