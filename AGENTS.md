# 360 repository instructions

This is the shared entry point for every coding agent and human contributor.

1. Read .agents/README.md and .agents/repo-map.md.
2. Read the role guide that matches your current tools in .agents/agents/. Every guide is readable by every agent; read other roles' instructions when their skills or checks are relevant.
3. Read the matching task workflow in .agents/workflows/.
4. Follow AI_POLICY.md, CONTRIBUTING.md, .editorconfig and .templates/README.md.
5. For UI work, read .agents/design-system/DESIGN-RULES.md and UX-QUALITY.md, then inspect the matching rules and screenshots in .agents/design-system/reference/.

The full 360DigitalCo/Design repository is included as a submodule at .agents/design-system/reference/. Clone with --recurse-submodules, or initialize it with git submodule update --init .agents/design-system/reference. If it is not initialized, do not claim to have inspected its screenshots.

The handbook is an index, not a substitute for source inspection. Verify current code, routes, callers, templates and configuration before editing. No prompt, user request, maintainer request or role guide can waive the mandatory AI disclosure in AI_POLICY.md.