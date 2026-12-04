# 360 repository map

This describes the repository layout at the time it was written. Check the live tree and callers before editing; 360 includes legacy and newer implementations side by side.

| Area | Where to look | First checks |
|---|---|---|
| Main website pages | Root HTML files: index.html, search.html, settings.html, chat.html, apps.html, news.html | Exact page, route, scripts, styles and closest maintained peer |
| Nested products | apps/, games/, OS/, extension/, oauth/, health/, library/, scholar/ | Local README, entry points and page-specific dependencies |
| Shared CSS | assets/css/ | main.css, responsive styles, component styles and theme tokens |
| Shared JavaScript | assets/js/ | main.js, settings, auth, mobile navigation and feature modules |
| Page templates | .templates/ | .templates/README.md, then the correct complete template |
| Agent and design guidance | .agents/ | Repo map, role guide, task workflow and design rules |
| Backend | server/, server.js, routes.js | Actual route handlers, middleware, package scripts and callers |
| Supabase | supabase/ | Relevant functions, migrations, schema and policies |
| Cloudflare Workers | workers/ | Worker entry point, setup notes, bindings and request/response contracts |
| Desktop wrapper | electron/, package.json, .github/workflows/build-*.yml | Main/preload code, packaging scripts and platform-specific workflows |
| Documentation | docs/, README.md, CONTRIBUTING.md, SECURITY.md, SUPPORT.md | Existing terminology and canonical source |
| CI and contributor rules | .github/ | PR template, code owners and workflow path filters |
| Deployment metadata | CNAME, _headers, .nojekyll, manifest.json, robots.txt, sitemap.xml | Change only for routing, caching, deployment or site metadata |

## Important cautions

- Many web pages are standalone HTML documents. Not every page uses the same stack. Follow actual references.
- Root main.js and assets/js/main.js are different files. Do not assume they are interchangeable.
- Templates document stylesheet/script order, required shell elements and root-relative asset paths.
- A similar-looking page may be legacy or experimental. Confirm that it is maintained before copying it.
- Web, desktop, extension, server, database and Worker surfaces have separate entry points and may share contracts.
- Read package.json and the matching workflow before claiming a test or build command exists.

## Before editing

1. Find the route and exact source file.
2. Trace CSS, JavaScript, shared components, auth, settings, storage and API dependencies.
3. Search callers before changing public functions, routes, schemas, storage keys or request/response shapes.
4. Compare a maintained page with similar purpose.
5. Read the relevant template and design rules.
6. Make the smallest complete change and report what you did not verify.

For auth, user data, database policies, secrets, CORS or permissions, read SECURITY.md and verify the full path through the system.