// Bot interface: a bot is { id, name, tagline, createBid }.
// createBid({ seed, leg, seat, botId }) returns bid(visibleState), where
// visibleState is { orderIndex, ordersLeft, size, ceiling, cost,
// capacityLeft, score, seat } and the return value is an integer bid or
// null to pass. Bots never see the opponent's bid: bids are sealed.

import { seededRandom } from './duel-engine.js';

function clampBid(bid, state) {
  if (state.capacityLeft < state.size) return null;
  if (state.ceiling <= state.cost) return null;
  return Math.max(state.cost + 1, Math.min(state.ceiling, Math.round(bid)));
}

export const sprintBot = {
  id: 'sprint',
  name: 'Sprint',
  tagline: 'Bids cost + 1 to win volume before capacity runs dry.',
  color: '#ffb454',
  createBid() {
    return (state) => clampBid(state.cost + 1, state);
  },
};

export const margeBot = {
  id: 'marge',
  name: 'Marge',
  tagline: 'Holds out for margin: about 2 points profit per unit.',
  color: '#4ade80',
  createBid() {
    return (state) => {
      const target = state.cost + Math.max(2, Math.round(state.size * 2));
      if (target > state.ceiling && state.ceiling - state.cost < 2) return null;
      return clampBid(target, state);
    };
  },
};

function taktikBid(state, aggression) {
  const headroom = state.ceiling - state.cost;
  if (headroom <= 0 || state.capacityLeft < state.size) return null;
  const scarcity = state.capacityLeft / Math.max(1, state.ordersLeft);
  const lateGame = state.ordersLeft <= 6;
  let share = 0.55 * aggression;
  if (scarcity < 0.8) share += 0.25;
  if (scarcity > 1.6) share -= 0.2;
  if (lateGame && state.capacityLeft >= state.size * 2) share -= 0.25;
  if (state.size >= 4 && scarcity < 0.7 && !lateGame) return null;
  return clampBid(state.cost + Math.max(1, Math.round(headroom * share)), state);
}

export const taktikV1Bot = {
  id: 'taktik-v1',
  name: 'Taktik v1',
  tagline: 'Adapts to remaining capacity and orders left. First version.',
  color: '#60a5fa',
  createBid() {
    return (state) => taktikBid(state, 1.0);
  },
};

export const taktikV2Bot = {
  id: 'taktik-v2',
  name: 'Taktik v2',
  tagline: 'Same brain, greedier: holds out for richer margins per unit.',
  color: '#38bdf8',
  createBid() {
    return (state) => taktikBid(state, 1.25);
  },
};

export const zufallFixBot = {
  id: 'zufall-fix',
  name: 'Zufall-fix',
  tagline: 'Seeded pseudo-random bids — chaotic, but replayable.',
  color: '#f472b6',
  createBid({ seed, leg, seat }) {
    const random = seededRandom(`zufall:${seed}:${leg}:${seat}`);
    return (state) => {
      const roll = random();
      if (roll < 0.12) return null;
      const headroom = state.ceiling - state.cost;
      return clampBid(state.cost + 1 + Math.floor(random() * Math.max(1, headroom)), state);
    };
  },
};

export const wallBot = {
  id: 'wall',
  name: 'Wall',
  tagline: 'Only small, rich orders. Passes on everything else.',
  color: '#c084fc',
  createBid() {
    return (state) => {
      if (state.size > 2) return null;
      if (state.ceiling - state.cost < 6) return null;
      return clampBid(state.ceiling - 2, state);
    };
  },
};

export const builtInBots = [sprintBot, margeBot, taktikV1Bot, taktikV2Bot, zufallFixBot, wallBot];

export function botById(id) {
  return builtInBots.find((bot) => bot.id === id) || builtInBots[0];
}

export function describeBotInterface() {
  return [
    '// A BotArena bot: createBid is called once per leg,',
    '// the returned bid() once per order, with only visible state.',
    'export const myBot = {',
    "  id: 'my-bot',",
    "  name: 'My Bot',",
    "  tagline: 'What it does, in one line.',",
    '  createBid({ seed, leg, seat }) {',
    '    return ({ size, ceiling, cost, capacityLeft, ordersLeft }) => {',
    '      if (capacityLeft < size || ceiling <= cost) return null; // pass',
    '      return cost + 2; // integer bid: above cost, at most ceiling',
    '    };',
    '  },',
    '};',
  ].join('\n');
}
