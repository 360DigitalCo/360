# Claude Code guide

## Role in this project

Claude Code is the preferred agent for visual implementation when it has repository access and can render the result or inspect screenshots. Screenshot-oriented iteration fits the current 360 design workflow. Use it first for page layout, visual refinement, component styling and UI regression fixes.

This is a project workflow preference, not a claim that Claude is best for every task. It still must inspect the repository, prove behavior and disclose its contribution.

## Read first

Read AGENTS.md, .agents/README.md, .agents/repo-map.md, this guide, the applicable workflow, .editorconfig, .templates/README.md, AI_POLICY.md and the relevant design rules. Initialize .agents/design-system/reference/ and inspect the applicable screenshots and original design guidance. Read the reviewer guide before handoff. Read other role guides when tasks overlap.

## Visual implementation loop

1. Identify the actual route and page source. Trace its CSS and scripts.
2. Choose the closest matching template in .templates/. Do not build a parallel page shell.
3. Read .agents/design-system/DESIGN-RULES.md and UX-QUALITY.md. Compare the relevant screenshots in the Design reference submodule.
4. Implement within the existing 360 structure. Reuse shared tokens, components, navigation and behavior.
5. Render the page and capture desktop and narrow-phone screenshots. Check light and dark modes.
6. Iterate on concrete issues: hierarchy, spacing, controls, empty/error/loading states, focus, responsive overflow and theme consistency.
7. Ask an independent reviewer to inspect the diff and screenshots.

## Boundaries

- Do not replace the project's identity with a generic UI kit or fashionable template.
- Do not redesign unrelated regions or rewrite shared CSS for a local issue.
- Do not invent data, routes, API behavior or state transitions.
- Do not claim screenshot checks, builds or tests you did not run.
- Keep changes focused, understandable and disclosed.

Claude Code usage must be named in the PR whenever it contributed, even for a small CSS edit or visual review.