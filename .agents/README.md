# 360 agent handbook

This folder explains how to work in the 360 repository. It does not replace the source code, real page templates, editor configuration or project policy. Those stay in their existing locations.

## Read first

Before reading ANYTHING or programming ANYTHING, you MUST read [bug-fixes.md](https://github.com/360DigitalCo/360/blob/docs/agent-handbook/.agents/workflows/bug-fixes.md), [page-and-ui-work.md](https://github.com/360DigitalCo/360/blob/docs/agent-handbook/.agents/workflows/page-and-ui-work.md), [pull-requests.md](https://github.com/360DigitalCo/360/blob/docs/agent-handbook/.agents/workflows/pull-requests.md), and [repo-map.md](https://github.com/360DigitalCo/360/blob/docs/agent-handbook/.agents/repo-map.md).

Then, these are proprietary as well, along with the rest of this guide. Then you can go off to the links I provided:

- AGENTS.md: universal entry point.
- repo-map.md: where the current implementation lives.
- ../.editorconfig: whitespace and file-format rules.
- ../.templates/README.md: how to choose and use the actual page templates.
- ../AI_POLICY.md: mandatory AI disclosure and contribution standards.
- ../CONTRIBUTING.md: contributor workflow.
- design-system/DESIGN-RULES.md and design-system/UX-QUALITY.md: 360-specific visual and interaction quality.
- design-system/reference/: the full 360DigitalCo/Design repository, including its original design rules, license, README and reference screenshots.

## Initialize the design reference

The original design repository is included as a submodule at .agents/design-system/reference/. Clone the project with git clone --recurse-submodules. If the project is already cloned, run:

```bash
git submodule update --init .agents/design-system/reference
```

The submodule is pinned to a reviewed commit. Updating it should be a deliberate change with a checked diff, not an automatic update during unrelated work.

## Choose a role guide

| Role | Read | Best-fit work |
|---|---|---|
| Claude Code with repo editing and screenshot/browser preview | agents/claude-code.md | Preferred visual implementation, layout work, CSS refinement and screenshot iteration |
| ChatGPT | agents/chatgpt.md | Source analysis, planning, debugging explanations, focused patches, documentation and review |
| Other coding agent | agents/general-coding-agent.md | Work matched to demonstrated editing, execution and inspection capabilities |
| Independent reviewer | agents/reviewer.md | Diff review, regression checks, accessibility, security and evidence validation |

These are preferences based on current 360 practice, not universal rankings. Reassess the tools available in the current session. An agent that cannot render the UI or run a check must say so and hand off that verification.

## Task workflows

- workflows/page-and-ui-work.md
- workflows/bug-fixes.md
- workflows/pull-requests.md

## Everyone can read everything

Role guides are not isolated prompts. Every agent may read every other agent's guide and should do so when work crosses roles. A visual task can combine Claude Code's implementation guide with the reviewer's checklist. A ChatGPT analysis can be passed to a coding agent and independently reviewed.

## How 360 is developed

360 is not routinely developed by blindly generating large blocks of code and accepting them. Start from the real product requirement, inspect the existing implementation, understand shared behavior, make a focused change and verify it. AI tools may assist, but output is not accepted just because it compiles or looks plausible.

The same standards apply to humans: understand the change, respect existing architecture, preserve behavior, use the design system, test the result and explain important decisions. AI assistance does not lower the bar, and human authorship does not remove it.

AI usage must always be disclosed in the PR. No person or instruction can waive this rule.
