// League and version comparison, both driven by the real duel engine.

import { runDuel } from './duel-engine.js';
import { builtInBots, botById } from './bots.js';

export const LEAGUE_SEEDS = ['league-101', 'league-202'];

export function runRoundRobinLeague(bots = builtInBots, seeds = LEAGUE_SEEDS) {
  const table = new Map(bots.map((bot) => [bot.id, {
    bot, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreTotal: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        for (const [first, second] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
          const log = runDuel(first, second, seed);
          duels.push(log);
          for (const bot of [first, second]) {
            const row = table.get(bot.id);
            row.played += 1;
            row.scoreTotal += log.totals[bot.id];
            if (log.winnerBotId === null) { row.draws += 1; row.points += 1; }
            else if (log.winnerBotId === bot.id) { row.wins += 1; row.points += 3; }
            else row.losses += 1;
          }
        }
      }
    }
  }
  const rows = [...table.values()]
    .map((row) => ({ ...row, averageScore: row.scoreTotal / Math.max(1, row.played) }))
    .sort((a, b) => b.points - a.points || b.averageScore - a.averageScore);
  return { rows, duels, seeds };
}

export function compareBotVersions(versionXId, versionYId, opponentIds, seeds) {
  const versionX = botById(versionXId);
  const versionY = botById(versionYId);
  const matches = [];
  const changedOrders = [];
  const summary = {
    x: { wins: 0, draws: 0, losses: 0, scoreTotal: 0 },
    y: { wins: 0, draws: 0, losses: 0, scoreTotal: 0 },
  };
  for (const opponentId of opponentIds) {
    const opponent = botById(opponentId);
    for (const seed of seeds) {
      const logX = runDuel(versionX, opponent, seed);
      const logY = runDuel(versionY, opponent, seed);
      matches.push({ opponent, seed, logX, logY });
      for (const [key, log, bot] of [['x', logX, versionX], ['y', logY, versionY]]) {
        summary[key].scoreTotal += log.totals[bot.id];
        if (log.winnerBotId === null) summary[key].draws += 1;
        else if (log.winnerBotId === bot.id) summary[key].wins += 1;
        else summary[key].losses += 1;
      }
      for (let legIndex = 0; legIndex < 2; legIndex++) {
        const entriesX = logX.legs[legIndex].entries;
        const entriesY = logY.legs[legIndex].entries;
        for (let k = 0; k < entriesX.length; k++) {
          const entryX = entriesX[k];
          const entryY = entriesY[k];
          const xWon = entryX.winnerBotId === versionX.id;
          const yWon = entryY.winnerBotId === versionY.id;
          const xProfit = xWon ? entryX.profit : 0;
          const yProfit = yWon ? entryY.profit : 0;
          if (xWon !== yWon || xProfit !== yProfit) {
            changedOrders.push({
              opponentName: opponent.name,
              seed,
              leg: legIndex + 1,
              index: entryX.index,
              size: entryX.size,
              ceiling: entryX.ceiling,
              xBid: entryX.bids.find((bid) => bid.botId === versionX.id)?.bid ?? null,
              yBid: entryY.bids.find((bid) => bid.botId === versionY.id)?.bid ?? null,
              xProfit,
              yProfit,
            });
          }
        }
      }
    }
  }
  const games = matches.length;
  summary.x.averageScore = summary.x.scoreTotal / games;
  summary.y.averageScore = summary.y.scoreTotal / games;
  summary.scoreDifference = summary.y.averageScore - summary.x.averageScore;
  return { versionX, versionY, matches, changedOrders, summary, seeds };
}
