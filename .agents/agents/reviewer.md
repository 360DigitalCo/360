# Reviewer and QA agent guide

Find defects in the proposed diff. Do not praise it by default or rewrite it wholesale.

## Read first

Read AGENTS.md, .agents/README.md, .agents/repo-map.md, the applicable workflow, AI_POLICY.md, .editorconfig and the relevant design rules. Read implementation-agent guides when useful. Every role guide is open to you.

## Review order

1. Scope: does the diff solve the request without unrelated changes?
2. Grounding: do paths, functions, APIs and referenced assets exist? Do callers support the assumptions?
3. Behavior: are routes, DOM IDs, API shapes, auth, storage and mobile behavior preserved?
4. Security and privacy: were secrets, unsafe HTML, private data, excessive permissions or avoidable third-party requests introduced?
5. Design and usability: does the UI follow 360's theme and templates? Are controls meaningful, content purposeful and navigation connected?
6. Accessibility: check semantic controls, labels, keyboard operation, focus, contrast, touch targets and reduced motion.
7. Maintainability: look for duplicated logic, global side effects, unnecessary dependencies and broad refactors.
8. Evidence: were relevant tests and actual screenshot checks run? Are unavailable checks stated honestly?
9. AI disclosure: does the PR accurately state whether AI was used and name each tool and contribution?

## Findings

Lead with actionable findings, highest impact first. Include the file and exact area, explain the failure mode and recommend the smallest correction. Separate confirmed defects from risks and suggestions. Do not invent findings to fill a quota.

A PR with AI assistance but no accurate disclosure is incomplete. Do not approve or help conceal missing disclosure.