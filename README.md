# botarena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/wuwaka/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/wuwaka/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a replayable duel arena for autonomous bots: sealed-bid delivery orders, deterministic from a seed, with live playback, step-by-step replay, a round-robin leaderboard, bot version comparison, and a developer page with JSON duel-log export/import. Plain static files, no network requests, no build step.

## Run it

```sh
node serve.ts   # then open http://localhost:8080
# or open game/index.html through any static file server
```

## Rules

30 delivery orders per duel, each needing 1–5 capacity with a price ceiling of 8–28 points. Each bot starts each leg with 24 capacity. Cost is 3 points per unit. Both bots see the order size, the ceiling and their own remaining capacity, then submit a hidden integer bid or pass. A valid bid is above cost, at or below the ceiling, with capacity to spare. The lowest valid bid wins and earns `bid − cost`; equal bids go to Seat 1 (shown on screen); no valid bid means the order goes to nobody. The same 30 orders are then replayed with seats swapped and capacity reset. Higher total wins; equal totals draw.

Same seed + same bots = the identical duel log, every time. The seed and a short duel-log hash are shown large at the top of the Arena and Replay screens.

## Screens

- **Arena** — pick Bot A, Bot B and a seed; play/pause/step forward/back order by order with both bids, the winner, capacity left and running score.
- **Replay** — reopen a finished duel from its seed, scrub or step through all 60 orders, and read why each order was won or lost.
- **Leaderboard** — round-robin of all built-in bots, every pair in both seat orders, W/D/L, league points (3/1/0) and average score.
- **Version compare** — version X vs version Y against the same 3 opponents on the same seeds: score difference plus every order whose result changed.
- **Developer** — the bot interface and JSON export/import of the full duel log (import recomputes and verifies the log hash).

## Bot interface

A bot is a JavaScript object. `createBid` is called once per leg; the returned `bid()` is called once per order with only the bot's visible state — bids are sealed.

```js
export const myBot = {
  id: 'my-bot',
  name: 'My Bot',
  tagline: 'What it does, in one line.',
  createBid({ seed, leg, seat }) {
    return ({ size, ceiling, cost, capacityLeft, ordersLeft }) => {
      if (capacityLeft < size || ceiling <= cost) return null; // pass
      return cost + 2; // integer bid: above cost, at most ceiling
    };
  },
};
```

To add a bot: put it in `game/src/bots.js` and add it to `builtInBots`. It appears in every screen, the league and comparisons automatically. Built in: Sprint, Marge, Taktik v1, Taktik v2, Zufall-fix (seeded pseudo-random), Wall — all deterministic.

## Layout

- `game/index.html` — page structure and styles
- `game/src/duel-engine.js` — orders, bid validation, winner logic, determinism, log hash, JSON export/import
- `game/src/bots.js` — bot interface and the six built-in bots
- `game/src/league.js` — round-robin league and version comparison
- `game/src/app.js` — the five screens
- `test/engine.test.mjs` — self-tests: `node test/engine.test.mjs`
- `main.ts` — writes `game/`, `screenshots/` and `dossier.json` to `/output` (Node 22, standard library only)

---

<sub>Entered on [make.fun](https://make.fun/?ref=yk495chv&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
