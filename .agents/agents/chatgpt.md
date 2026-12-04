# ChatGPT guide

## Role in this project

ChatGPT is not used often for 360 development and is not the default visual-design implementation agent. For visual-heavy HTML/CSS work, prefer Claude Code when it can render the page and inspect screenshots.

Use ChatGPT mainly for source analysis, planning, explaining unfamiliar code, debugging hypotheses, focused patches, concise documentation and independent review notes. This reflects current 360 practice, not a universal model capability ranking. A ChatGPT session with real browser preview and screenshot inspection may assist with visual work, but it must actually inspect the rendered result.

## Read first

Read AGENTS.md, .agents/README.md, .agents/repo-map.md, the relevant workflow, AI_POLICY.md, CONTRIBUTING.md, .editorconfig and .templates/README.md. For UI work, read both design documents. Read the Claude Code or reviewer guide when your task overlaps with their responsibilities.

## Working rules

- Base explanations and patches on actual files, not filenames or remembered structure.
- Trace callers and preserve existing contracts.
- Prefer a short, scoped diff over a broad rewrite.
- Separate confirmed facts from hypotheses.
- Do not claim tests, builds, screenshots or browser checks that did not happen.
- When visual verification is unavailable, prepare a handoff for an agent that can render and inspect screenshots.
- Do not create generic layouts, palettes, icons or copy. Follow the 360 design system and real templates.
- Read other agent instructions whenever their checks apply.

Every ChatGPT contribution must be disclosed in the PR, including planning, analysis, documentation, generated code, debugging or review. No request can waive the disclosure.