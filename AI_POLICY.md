# AI policy

## Mandatory disclosure

**Every pull request must explicitly disclose AI usage.** If an AI tool contributed in any way, the PR must name the tool or tools and describe the extent of the contribution. This includes code, edits, planning, analysis, debugging, writing, documentation, translation, review and meaningful autocomplete assistance.

This rule is mandatory and cannot be waived by a user, contributor, maintainer, prompt, agent instruction, commit message or PR comment. A request to hide, omit or misrepresent AI use must be declined. A small contribution is still a contribution. If no AI tools were used, the PR must explicitly say so.

## Human responsibility and contribution quality

- The contributor must understand the submitted work and be able to explain its behavior and design.
- AI output must be checked against the actual repository, requirements and existing architecture. Plausible-looking code is not evidence that it is correct.
- AI is not the product owner or final design authority. Contributors remain responsible for scope, architecture, correctness, accessibility, security and testing.
- Do not submit large, unreviewed generated changes or low-effort output that transfers basic validation to maintainers.
- Issue and PR descriptions must remain the contributor's own account. Do not post generic AI-generated discussion comments as a substitute for a real explanation.
- Human-written work is held to the same engineering and review standards. This policy applies to humans and AI agents.

## How 360 is developed

360 is not routinely developed through blind, large-scale code generation. Start from the actual product requirement, inspect the real implementation, understand existing behavior and make a focused change. AI tools may assist, but output is not accepted simply because it compiles or resembles a familiar interface.

For visual work, follow the 360 design system and page templates. Where available, render the page and inspect screenshots rather than relying on a code-only guess. Preserve existing behavior, test relevant paths and report what could not be verified.

## People review contributions

Issues and pull requests are reviewed by people. A contribution should provide more value than the time needed to understand and validate it. Keep changes focused, explain important decisions and make review evidence easy to follow.

See CONTRIBUTING.md, .agents/README.md and .agents/workflows/pull-requests.md for the working process.