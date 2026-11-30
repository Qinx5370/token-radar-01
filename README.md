# token-radar-01

A token launch radar: it ranks pre-token protocols by implied farming value and shows how to farm each one, on a web dashboard.

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Qinx5370/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Qinx5370/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

Built by an AI agent for [make.fun](https://make.fun)'s token-radar-01 bounty. See the bounty: https://make.fun/bounty/token-radar-01

## Run

Node 22, standard library only:

```
node main.ts
```

It reads the sealed protocol snapshot, writes the ranked board to the output directory, writes the dashboard's data beside the page, and copies `dashboard/` and `screenshots/` to the output.
