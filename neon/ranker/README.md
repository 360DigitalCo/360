# Neon page authority ranker

The ranker builds a normalized URL graph from `crawled_pages.outbound_links`, collapses HTTP/HTTPS and `www` variants into one node, deduplicates each source-to-target edge, and computes ten PageRank iterations. It writes `page_rank` and `inbound_link_count` back to every indexed representation of each canonical node.

The `/rank` route accepts Neon Function Trigger deliveries only. It is intended to run on a daily UTC schedule, not on search requests.

The build workflow bundles this function with `pg` into `bundle.zip.b64` for Neon deployment.
