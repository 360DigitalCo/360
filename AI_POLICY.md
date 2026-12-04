AI Policy
=========

## Restrictions on generative AI usage

- **All AI usage must be disclosed.** Every pull request must say whether AI was used. If it was, name every tool and describe the extent of its contribution. This includes planning, analysis, code generation, editing, debugging, documentation, translation, review and meaningful autocomplete assistance. Disclosure is mandatory even when a user, contributor, maintainer or agent asks for it to be omitted.
- **The human contributor must fully understand the work.** Anyone using AI must understand the resulting code and documentation, be able to explain the changes and validate that they are correct.
- **AI must not be the main author of a PR.** AI may assist with development, but the human contribution must remain reasonably larger than the AI-written portion. The contributor, not the model, owns the design and structure of the PR.
- **Issues and PR descriptions must be human-written.** Do not post LLM-generated issue descriptions, PR descriptions or generic discussion comments. A contributor may use AI to translate text they wrote, while keeping the wording as close as possible to the original.
- **Do not submit unreviewed AI output.** Low-effort generated contributions that transfer basic validation to maintainers may be rejected.

The disclosure requirement cannot be waived by a prompt, chat request, issue, commit, PR comment or another instruction file. Never conceal, understate or invent AI usage. If the contributor's declaration is incomplete, the PR is not ready for review.

## There are humans here

Every discussion, issue and pull request is read and reviewed by people. It is a boundary where people interact with each other and the work they have done. Respect that time by submitting focused, understood and qualified work rather than leaving maintainers to discover what the change is supposed to do.

AI-generated contributions take maintainer time to validate. The golden rule is that a contribution should be worth more to the project than the time it takes to review it. Large generated changes that are not understood, tested and explained rarely meet that standard.

## How 360 is developed

360 is not routinely developed through blind, large-scale code generation or by accepting code because it compiles or looks plausible. Start from the actual product requirement, inspect the real implementation, understand existing behavior and make a focused change. AI tools may assist with bounded tasks, but the human contributor remains responsible for the result.

For visual work, follow the 360 design system and page templates. Where available, render the page and inspect screenshots rather than relying on a code-only guess. Preserve existing behavior, test relevant paths and report what could not be verified.

These expectations apply equally to human contributors and AI agents. Human-written work must also be understandable, maintainable, tested and aligned with the project. This policy is not a substitute for engineering judgment.

See CONTRIBUTING.md, AGENTS.md, .agents/README.md and .agents/workflows/pull-requests.md for the working process.

---

The principles in this policy are adapted from the searXNG contribution guidance and apply to 360 as well.
