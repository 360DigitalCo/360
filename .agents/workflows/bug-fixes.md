# Bug-fix workflow

1. Reproduce the issue or identify a reliable, source-backed failure path.
2. Find the actual implementation and trace its callers, state, data and shared dependencies.
3. Distinguish the root cause from symptoms. Do not change unrelated code to hide the symptom.
4. Make the smallest complete fix and preserve existing contracts.
5. Add or update a focused test when the project has an appropriate test path.
6. Verify the original failure and likely regression cases. Check neighboring functionality if it shares state or components.
7. For UI bugs, render the actual page and check relevant desktop/phone, light/dark, keyboard and reduced-motion states when tools permit.
8. Report what was reproduced, what changed, checks run and checks not available.

Do not claim a bug is fixed based only on a plausible code edit. Disclose all AI assistance in the PR. Do not create your PR unless you have a PoC and you must attach screenshots if possible from your PoC OR a video. One of those two is required, not just a description.
