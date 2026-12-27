// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
// A duel is 30 orders played twice with the seats swapped. Every bot starts
// each leg with 24 capacity. Cost is 3 points per capacity unit; a valid bid
// is an integer above cost, at or below the ceiling, with capacity to spare.
// The lowest valid bid wins; Seat 1 wins ties (fixed seat priority).

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_BREAK_SEAT = 1;

export function hashSeedString(seed) {
  let h1 = 0xdeadbeef ^ 0;
  let h2 = 0x41c6ce57 ^ 0;
  const text = String(seed);
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return [h2 >>> 0, h1 >>> 0];
}

export function seededRandom(seed) {
  let [a, b] = hashSeedString(seed);
  let c = 0x9e3779b9;
  let d = 0x243f6a88;
  return function nextRandom() {
    a |= 0; b |= 0; c |= 0; d |= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

export function generateOrders(seed) {
  const random = seededRandom(`orders:${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(random() * 5);
    const ceiling = 8 + Math.floor(random() * 21);
    orders.push({ index: i + 1, size, ceiling, cost: size * COST_PER_UNIT });
  }
  return orders;
}

export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined || bid === 'pass') {
    return { valid: false, passed: true, reason: 'passed' };
  }
  if (!Number.isInteger(bid)) return { valid: false, passed: false, reason: 'bid is not an integer' };
  if (capacityLeft < order.size) return { valid: false, passed: false, reason: 'not enough capacity' };
  if (bid <= order.cost) return { valid: false, passed: false, reason: `bid must beat cost ${order.cost}` };
  if (bid > order.ceiling) return { valid: false, passed: false, reason: `bid above ceiling ${order.ceiling}` };
  return { valid: true, passed: false, reason: 'valid bid' };
}

export function decideOrderWinner(seat1, seat2) {
  const valid = [seat1, seat2].filter((entry) => entry.verdict.valid);
  if (valid.length === 0) return { winnerSeat: null, why: 'No valid bid — the order goes to nobody.' };
  if (valid.length === 1) {
    const only = valid[0];
    return { winnerSeat: only.seat, why: `Only ${only.botName} made a valid bid (${only.bid}).` };
  }
  if (seat1.bid === seat2.bid) {
    return {
      winnerSeat: TIE_BREAK_SEAT,
      why: `Equal bids at ${seat1.bid} — Seat 1 has fixed tie priority, so ${seat1.botName} wins.`,
    };
  }
  const winner = seat1.bid < seat2.bid ? seat1 : seat2;
  const loser = winner === seat1 ? seat2 : seat1;
  return {
    winnerSeat: winner.seat,
    why: `${winner.botName} bid ${winner.bid}, undercutting ${loser.botName} at ${loser.bid}. Lowest valid bid wins.`,
  };
}

function playLeg(seat1Bot, seat2Bot, orders, seed, leg) {
  const players = [seat1Bot, seat2Bot].map((bot, i) => ({
    bot,
    seat: i + 1,
    capacityLeft: START_CAPACITY,
    score: 0,
    ordersWon: 0,
    createBid: bot.createBid({ seed, leg, seat: i + 1, botId: bot.id }),
  }));
  const entries = [];
  for (const order of orders) {
    const bids = players.map((player) => {
      const visibleState = {
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index + 1,
        size: order.size,
        ceiling: order.ceiling,
        cost: order.cost,
        capacityLeft: player.capacityLeft,
        score: player.score,
        seat: player.seat,
      };
      let bid = null;
      try {
        bid = player.createBid(visibleState);
      } catch {
        bid = null;
      }
      return {
        seat: player.seat,
        botId: player.bot.id,
        botName: player.bot.name,
        bid: bid === undefined ? null : bid,
        verdict: validateBid(bid, order, player.capacityLeft),
      };
    });
    const decision = decideOrderWinner(bids[0], bids[1]);
    let profit = 0;
    if (decision.winnerSeat !== null) {
      const winner = players[decision.winnerSeat - 1];
      profit = bids[decision.winnerSeat - 1].bid - order.cost;
      winner.capacityLeft -= order.size;
      winner.score += profit;
      winner.ordersWon += 1;
    }
    entries.push({
      leg,
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      bids,
      winnerSeat: decision.winnerSeat,
      winnerBotId: decision.winnerSeat === null ? null : players[decision.winnerSeat - 1].bot.id,
      why: decision.why,
      profit,
      capacityAfter: players.map((player) => player.capacityLeft),
      scoreAfter: players.map((player) => player.score),
    });
  }
  return {
    leg,
    seatBotIds: players.map((player) => player.bot.id),
    entries,
    legScores: players.map((player) => player.score),
    capacityLeft: players.map((player) => player.capacityLeft),
    ordersWon: players.map((player) => player.ordersWon),
  };
}

export function shortHashOfLog(log) {
  const canonical = JSON.stringify({
    seed: log.seed,
    bots: log.bots,
    orders: log.orders,
    legs: log.legs.map((leg) => leg.entries.map((entry) => [
      entry.index, entry.bids.map((bid) => bid.bid), entry.winnerBotId, entry.profit,
    ])),
    totals: log.totals,
  });
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b);
  }
  const hex = (value) => (value >>> 0).toString(16).padStart(8, '0');
  return `${hex(h1)}${hex(h2)}`.slice(0, 10);
}

export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const leg1 = playLeg(botA, botB, orders, seed, 1);
  const leg2 = playLeg(botB, botA, orders, seed, 2);
  const totals = {
    [botA.id]: leg1.legScores[0] + leg2.legScores[1],
    [botB.id]: leg1.legScores[1] + leg2.legScores[0],
  };
  const winnerBotId = totals[botA.id] === totals[botB.id]
    ? null
    : (totals[botA.id] > totals[botB.id] ? botA.id : botB.id);
  const log = {
    format: 'botarena-duel-log/v1',
    seed: String(seed),
    bots: [botA.id, botB.id],
    botNames: { [botA.id]: botA.name, [botB.id]: botB.name },
    orders,
    legs: [leg1, leg2],
    totals,
    winnerBotId,
    tieBreak: 'Seat 1 wins equal bids',
  };
  log.hash = shortHashOfLog(log);
  return log;
}

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (log.format !== 'botarena-duel-log/v1') throw new Error('Not a botarena-duel-log/v1 document.');
  if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_DUEL) {
    throw new Error('Duel log must hold exactly 30 orders.');
  }
  if (!Array.isArray(log.legs) || log.legs.length !== 2) throw new Error('Duel log must hold two legs.');
  const expected = shortHashOfLog(log);
  if (log.hash !== expected) throw new Error(`Hash mismatch: log says ${log.hash}, recomputed ${expected}.`);
  return log;
}
