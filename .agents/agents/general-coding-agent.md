# General coding agent guide

Use this guide when the assigned agent is not specifically Claude Code or ChatGPT.

## Assign work by demonstrated capability

- Can edit the repository and inspect rendered screenshots: may own visual implementation after reading the Claude Code and page/UI guides.
- Can edit and run code but cannot inspect rendered UI: own scoped logic, bug fixes, migrations or tests, but not visual sign-off.
- Can reason over source without safe editing or execution: produce a source-backed plan, file map or review notes.
- Has limited context or patch capability: keep the task bounded and hand it to a stronger reviewer.

Use capabilities available in the current session, not marketing claims or assumptions about a model.

## Read first

Read AGENTS.md, .agents/README.md, .agents/repo-map.md, your task workflow, .editorconfig, .templates/README.md and AI_POLICY.md. Read every specialized agent guide relevant to the task. All guides are available to every agent.

## Rules

- Inspect the real implementation and trace callers.
- Make the smallest change that completely solves the task.
- Reuse established routes, templates, tokens, components and conventions.
- Preserve behavior outside the requested scope.
- Do not invent APIs, data, secrets, screenshots or test results.
- Do not add dependencies or external services without a concrete need.
- Report checks run and anything not verified.
- Disclose every AI tool that contributed, including analysis and documentation.