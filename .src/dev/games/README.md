# 360 game test builds

This folder contains isolated development copies for testing. Do not overwrite the production games under `/games/` while a test build is being evaluated.

## Test catalog

Open the [development games page](https://360-search.com/.src/dev/games/).

| Test build | Original | Current work |
|---|---|---|
| [Penguin Knockout](penguin-knockout.html) | [Production game](/games/PenguinKnockout.html) | Responsive playfield, touch-drag aiming and release-to-launch |
| [StarBlasted](starblasted.html) | [Production game](/games/StarBlasted.html) | Touch movement pad, touch aiming, sustained fire and inventory action |
| [Apex Runner](apex-runner.html) | [Production game](/games/ApexRunner.html) | Mobile viewport and touch driving controls |

## Test expectations

- Test each build on desktop and a narrow phone.
- For touch games, hold and release each control, drag aiming/steering, release outside a control, and switch tabs while a control is held. No input should remain stuck.
- Check pause, game-over and restart flows.
- Reward/presence scripts are intentionally omitted from these copies so test sessions do not enter production rewards.
- Apex Runner uses `apexRunnerDevSaveV1`, separate from its production save.
- Production game files remain unchanged until a test build is accepted and explicitly promoted.
