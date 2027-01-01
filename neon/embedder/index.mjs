import { Pool } from "pg";

const JINA_KEY = process.env.JINA_KEY || "";
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000
});

async function backfillEmbeddings() {
  if (!JINA_KEY) throw new Error("JINA_KEY is not configured");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout = '90s'");

    const selected = await client.query(`
      SELECT id, url, title, description, LEFT(body_text, 3500) AS body_text
      FROM crawled_pages
      WHERE status = 'ok'
        AND (embed_model IS DISTINCT FROM 'jina-v3' OR embedding IS NULL)
      ORDER BY id
      LIMIT 32
      FOR UPDATE SKIP LOCKED
    `);

    const pages = selected.rows;
    if (!pages.length) {
      await client.query("COMMIT");
      const remaining = await client.query(`
        SELECT COUNT(*)::integer AS count
        FROM crawled_pages
        WHERE status = 'ok'
          AND (embed_model IS DISTINCT FROM 'jina-v3' OR embedding IS NULL)
      `);
      return { processed: 0, remaining: Number(remaining.rows[0]?.count || 0) };
    }

    const input = pages.map((page) =>
      [page.title, page.description, page.body_text, page.url]
        .filter(Boolean)
        .join(" ")
        .trim()
        .slice(0, 4000)
    );

    const response = await fetch("https://api.jina.ai/v1/embeddings", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${JINA_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "jina-embeddings-v3",
        task: "retrieval.passage",
        dimensions: 512,
        input
      }),
      signal: AbortSignal.timeout(25000)
    });

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`Jina embeddings returned ${response.status}: ${detail.slice(0, 300)}`);
    }

    const payload = await response.json();
    const vectors = (payload.data || []).slice().sort((a, b) => a.index - b.index);
    if (vectors.length !== pages.length) {
      throw new Error(`Jina returned ${vectors.length} vectors for ${pages.length} pages`);
    }

    const ids = [];
    const values = [];
    for (let i = 0; i < pages.length; i++) {
      const vector = vectors[i]?.embedding;
      if (!Array.isArray(vector) || vector.length !== 512 || !vector.every(Number.isFinite)) {
        throw new Error(`Invalid 512-dimensional embedding at batch index ${i}`);
      }
      ids.push(pages[i].id);
      values.push(JSON.stringify(vector));
    }

    const updated = await client.query(`
      UPDATE crawled_pages AS page
      SET embedding = item.embedding::vector,
          embed_model = 'jina-v3'
      FROM unnest($1::bigint[], $2::text[]) AS item(id, embedding)
      WHERE page.id = item.id
    `, [ids, values]);

    await client.query("COMMIT");

    const remaining = await client.query(`
      SELECT COUNT(*)::integer AS count
      FROM crawled_pages
      WHERE status = 'ok'
        AND (embed_model IS DISTINCT FROM 'jina-v3' OR embedding IS NULL)
    `);

    return {
      processed: updated.rowCount || 0,
      remaining: Number(remaining.rows[0]?.count || 0)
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
    if (url.pathname !== "/backfill" || request.method !== "POST") {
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
      const result = await backfillEmbeddings();
      console.log("Jina embedding backfill", JSON.stringify(result));
      return Response.json({ ok: true, ...result });
    } catch (error) {
      console.error("Jina embedding backfill failed", error);
      return Response.json({ error: String(error?.message || error) }, { status: 500 });
    }
  }
};
