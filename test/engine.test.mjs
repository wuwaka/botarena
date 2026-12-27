// Self-tests for the BotArena engine: determinism, rules, league maths.
import assert from 'node:assert';
import {
  generateOrders, runDuel, validateBid, decideOrderWinner,
  exportDuelLogJson, importDuelLogJson, ORDERS_PER_DUEL, START_CAPACITY,
} from '../game/src/duel-engine.js';
import { builtInBots, botById } from '../game/src/bots.js';
import { runRoundRobinLeague, compareBotVersions } from '../game/src/league.js';

let passed = 0;
function check(name, fn) { fn(); passed++; console.log(`ok - ${name}`); }

check('30 orders, sizes 1-5, ceilings 8-28, cost 3/unit', () => {
  const orders = generateOrders('20261228');
  assert.equal(orders.length, ORDERS_PER_DUEL);
  for (const order of orders) {
    assert.ok(order.size >= 1 && order.size <= 5);
    assert.ok(order.ceiling >= 8 && order.ceiling <= 28);
    assert.equal(order.cost, order.size * 3);
  }
});

check('same seed and bots produce the identical duel log and hash', () => {
  const a = runDuel(botById('taktik-v2'), botById('sprint'), '20261228');
  const b = runDuel(botById('taktik-v2'), botById('sprint'), '20261228');
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.hash, b.hash);
  const c = runDuel(botById('taktik-v2'), botById('sprint'), 'other-seed');
  assert.notEqual(c.hash, a.hash);
});

check('two legs, seats swapped, capacity resets to 24 each leg', () => {
  const log = runDuel(botById('marge'), botById('wall'), 'seats');
  assert.deepEqual(log.legs[0].seatBotIds, ['marge', 'wall']);
  assert.deepEqual(log.legs[1].seatBotIds, ['wall', 'marge']);
  assert.deepEqual(log.legs[0].entries.map((e) => e.size), log.legs[1].entries.map((e) => e.size));
  for (const leg of log.legs) {
    assert.equal(leg.entries.length, 30);
    for (const entry of leg.entries) {
      assert.ok(entry.capacityAfter.every((cap) => cap >= 0 && cap <= START_CAPACITY));
    }
  }
});

check('bid validation: above cost, at most ceiling, capacity, integer, pass', () => {
  const order = { size: 2, ceiling: 20, cost: 6 };
  assert.equal(validateBid(7, order, 24).valid, true);
  assert.equal(validateBid(6, order, 24).valid, false);
  assert.equal(validateBid(21, order, 24).valid, false);
  assert.equal(validateBid(7.5, order, 24).valid, false);
  assert.equal(validateBid(7, order, 1).valid, false);
  assert.equal(validateBid(null, order, 24).passed, true);
});

check('lowest valid bid wins, Seat 1 wins ties, no valid bid goes to nobody', () => {
  const mk = (seat, bid) => ({
    seat, botName: `B${seat}`, bid,
    verdict: validateBid(bid, { size: 1, ceiling: 28, cost: 3 }, 24),
  });
  assert.equal(decideOrderWinner(mk(1, 10), mk(2, 9)).winnerSeat, 2);
  assert.equal(decideOrderWinner(mk(1, 10), mk(2, 10)).winnerSeat, 1);
  assert.equal(decideOrderWinner(mk(1, null), mk(2, null)).winnerSeat, null);
  assert.equal(decideOrderWinner(mk(1, null), mk(2, 12)).winnerSeat, 2);
});

check('scores equal sum of profits; winner is the higher total or draw', () => {
  for (const seed of ['a', 'b', 'c', '20261228']) {
    const log = runDuel(botById('zufall-fix'), botById('taktik-v1'), seed);
    for (const botId of log.bots) {
      const profitSum = log.legs.flatMap((leg) => leg.entries)
        .filter((entry) => entry.winnerBotId === botId)
        .reduce((sum, entry) => sum + entry.profit, 0);
      assert.equal(log.totals[botId], profitSum);
    }
    const [x, y] = log.bots;
    if (log.totals[x] === log.totals[y]) assert.equal(log.winnerBotId, null);
    else assert.equal(log.winnerBotId, log.totals[x] > log.totals[y] ? x : y);
  }
});

check('all built-in bots are deterministic across repeated duels', () => {
  for (const bot of builtInBots) {
    const a = runDuel(bot, botById('sprint'), 'det');
    const b = runDuel(bot, botById('sprint'), 'det');
    assert.equal(a.hash, b.hash, bot.id);
  }
});

check('export/import round-trips and tampering is refused', () => {
  const log = runDuel(botById('sprint'), botById('marge'), 'json');
  const restored = importDuelLogJson(exportDuelLogJson(log));
  assert.equal(restored.hash, log.hash);
  const tampered = exportDuelLogJson(log).replace('"profit": 1', '"profit": 9');
  if (tampered !== exportDuelLogJson(log)) assert.throws(() => importDuelLogJson(tampered));
});

check('league maths: played, points 3/1, averages', () => {
  const { rows, duels } = runRoundRobinLeague();
  assert.equal(rows.length, builtInBots.length);
  const pairs = (builtInBots.length * (builtInBots.length - 1)) / 2;
  assert.equal(duels.length, pairs * 2 * 2);
  for (const row of rows) {
    assert.equal(row.played, (builtInBots.length - 1) * 4);
    assert.equal(row.wins + row.draws + row.losses, row.played);
    assert.equal(row.points, row.wins * 3 + row.draws);
    assert.ok(Math.abs(row.averageScore - row.scoreTotal / row.played) < 1e-9);
  }
  const totalWins = rows.reduce((sum, row) => sum + row.wins, 0);
  const totalLosses = rows.reduce((sum, row) => sum + row.losses, 0);
  assert.equal(totalWins, totalLosses);
});

check('version comparison: same opponents and seeds, changed orders listed', () => {
  const result = compareBotVersions('taktik-v1', 'taktik-v2', ['sprint', 'marge', 'zufall-fix'], ['alpha', 'bravo', 'charlie']);
  assert.equal(result.matches.length, 9);
  assert.ok(result.changedOrders.length > 0);
  for (const match of result.matches) assert.equal(match.logX.seed, match.logY.seed);
});

console.log(`\n${passed} checks passed`);
