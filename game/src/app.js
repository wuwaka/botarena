// BotArena screens: arena, replay, leaderboard, version compare, developer.
// Every screen renders from a real duel log produced by duel-engine.js.

import { runDuel, exportDuelLogJson, importDuelLogJson, START_CAPACITY } from './duel-engine.js';
import { builtInBots, botById, describeBotInterface } from './bots.js';
import { runRoundRobinLeague, compareBotVersions } from './league.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

function fillBotSelect(select, selectedId) {
  select.innerHTML = builtInBots
    .map((bot) => `<option value="${bot.id}"${bot.id === selectedId ? ' selected' : ''}>${bot.name}</option>`)
    .join('');
}

function flatEntries(log) {
  return log.legs.flatMap((leg) => leg.entries);
}

function stateAt(log, step) {
  // step = number of orders revealed, 0..60 across both legs.
  const entries = flatEntries(log);
  const shown = entries.slice(0, step);
  const current = step > 0 ? entries[step - 1] : null;
  const next = step < entries.length ? entries[step] : null;
  const scores = { [log.bots[0]]: 0, [log.bots[1]]: 0 };
  const capacity = { [log.bots[0]]: START_CAPACITY, [log.bots[1]]: START_CAPACITY };
  for (const entry of shown) {
    if (entry.winnerBotId) {
      scores[entry.winnerBotId] += entry.profit;
      capacity[entry.winnerBotId] = entry.capacityAfter[entry.winnerSeat - 1];
    }
    if (entry.index === 30 && entry.leg === 1) {
      capacity[log.bots[0]] = START_CAPACITY;
      capacity[log.bots[1]] = START_CAPACITY;
    }
  }
  return { entries, current, next, scores, capacity };
}

function botCardHtml(log, botId, state, seatLabel) {
  const bot = botById(botId);
  const entry = state.current;
  const bid = entry ? entry.bids.find((item) => item.botId === botId) : null;
  const won = entry && entry.winnerBotId === botId;
  let chip = '<span class="bidchip pass">sealed bid…</span>';
  if (bid) {
    if (!bid.verdict.valid) chip = `<span class="bidchip pass">${bid.bid === null ? 'PASS' : `bid ${bid.bid} ✗`} · ${bid.verdict.reason}</span>`;
    else chip = `<span class="bidchip${won ? ' won' : ''}">bid ${bid.bid}${won ? ` · +${entry.profit} pts` : ''}</span>`;
  }
  const cap = state.capacity[botId];
  return `<div class="botcard${won ? ' winner' : ''}">
    <div class="botseat">${seatLabel}</div>
    <div class="botname" style="color:${bot.color}">${bot.name}</div>
    <div class="bottag">${bot.tagline}</div>
    <div class="score">${state.scores[botId]} <small>pts total</small></div>
    ${chip}
    <div class="capbar"><div class="capfill" style="width:${(cap / START_CAPACITY) * 100}%;background:${bot.color}"></div></div>
    <div class="caplabel">Capacity left: ${cap} / ${START_CAPACITY}</div>
  </div>`;
}

function orderCardHtml(log, state, step) {
  const entry = state.current || state.next;
  if (!entry) return '<div class="ordercard"><div class="kicker">DUEL COMPLETE</div></div>';
  const revealing = Boolean(state.current);
  const legLabel = entry.leg === 1 ? 'Leg 1 — original seats' : 'Leg 2 — seats swapped';
  const why = revealing
    ? entry.why
    : 'Bids are sealed. Step forward to reveal both bids and the winner.';
  return `<div class="ordercard">
    <div class="kicker">${legLabel.toUpperCase()}</div>
    <div class="orderbig">Order ${entry.index} / 30</div>
    <div class="orderfacts">
      Needs <b>${entry.size} capacity</b> · ceiling <b>${entry.ceiling} pts</b><br>
      Cost <b>${entry.cost} pts</b> (3/unit) · valid bids ${entry.cost + 1}–${entry.ceiling}
    </div>
    <div class="why">${why}</div>
    <div class="muted" style="margin-top:8px;font-size:13px">${step} of 60 orders revealed · Seat 1 wins ties</div>
  </div>`;
}

function renderVersus(container, log, step) {
  const state = stateAt(log, step);
  const leg = step > 30 ? 2 : 1;
  const seat1Bot = leg === 1 ? log.bots[0] : log.bots[1];
  const seat2Bot = leg === 1 ? log.bots[1] : log.bots[0];
  container.innerHTML =
    botCardHtml(log, seat1Bot, state, 'SEAT 1 · TIE PRIORITY') +
    orderCardHtml(log, state, step) +
    botCardHtml(log, seat2Bot, state, 'SEAT 2');
  return state;
}

function renderChips(container, log, step, onJump) {
  const entries = flatEntries(log);
  container.innerHTML = entries.map((entry, i) => {
    let cls = 'chip';
    if (i < step) {
      if (entry.winnerBotId === log.bots[0]) cls += ' done-a';
      else if (entry.winnerBotId === log.bots[1]) cls += ' done-b';
      else cls += ' done-none';
    }
    if (i === step - 1) cls += ' current';
    const label = entry.leg === 1 ? entry.index : `′${entry.index}`;
    return `<button class="${cls}" data-step="${i + 1}" title="Leg ${entry.leg} order ${entry.index}">${label}</button>`;
  }).join('');
  container.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => onJump(Number(chip.dataset.step)));
  });
}

function resultText(log) {
  const [a, b] = log.bots;
  if (log.winnerBotId === null) return `Draw ${log.totals[a]}–${log.totals[b]}`;
  const winner = botById(log.winnerBotId);
  return `${winner.name} wins ${log.totals[log.winnerBotId]}–${log.totals[log.winnerBotId === a ? b : a]}`;
}

function showSeedAndHash(log) {
  $('seedBig').textContent = log.seed;
  $('hashBig').textContent = log.hash;
}

// ---- Arena ----
const arena = { log: null, step: 0, timer: null };
function arenaRender() {
  renderVersus($('arenaVersus'), arena.log, arena.step);
  renderChips($('arenaChips'), arena.log, arena.step, (step) => { arena.step = step; arenaRender(); });
  $('arenaProgress').style.width = `${(arena.step / 60) * 100}%`;
  $('arenaWhere').textContent = arena.step === 60
    ? resultText(arena.log)
    : `Leg ${arena.step > 30 ? 2 : 1} · order ${arena.step % 30 || (arena.step ? 30 : 0)} of 30`;
  $('arenaBack').disabled = arena.step === 0;
  $('arenaStep').disabled = arena.step === 60;
  showSeedAndHash(arena.log);
}
function arenaNewDuel(step = 0) {
  arena.log = runDuel(botById($('arenaBotA').value), botById($('arenaBotB').value), $('arenaSeed').value || '1');
  arena.step = step;
  $('arenaResult').textContent = `Full-duel result (both legs): ${resultText(arena.log)}`;
  arenaRender();
}
function arenaStop() {
  if (arena.timer) clearInterval(arena.timer);
  arena.timer = null;
  $('arenaPlay').textContent = '▶ Play';
}

// ---- Replay ----
const replay = { log: null, step: 0 };
function replayRender() {
  renderVersus($('replayVersus'), replay.log, replay.step);
  renderChips($('replayChips'), replay.log, replay.step, (step) => { replay.step = step; replayRender(); });
  $('replaySlider').value = replay.step;
  $('replayWhere').textContent = replay.step === 60
    ? resultText(replay.log)
    : `${replay.step} / 60 orders`;
  showSeedAndHash(replay.log);
}
function replayOpen(step = 0, log = null) {
  replay.log = log || runDuel(botById($('replayBotA').value), botById($('replayBotB').value), $('replaySeed').value || '1');
  replay.step = step;
  $('replayResult').textContent = `${resultText(replay.log)} · hash ${replay.log.hash} · reopening this seed always rebuilds this log`;
  replayRender();
}

// ---- Leaderboard ----
function renderLeague() {
  const { rows } = runRoundRobinLeague();
  $('leagueTable').innerHTML = `<table>
    <tr><th>#</th><th>BOT</th><th>PLAYED</th><th>W</th><th>D</th><th>L</th><th>LEAGUE PTS</th><th>AVG SCORE</th></tr>
    ${rows.map((row, i) => `<tr>
      <td class="rank">${i + 1}</td>
      <td><span class="dot" style="background:${row.bot.color}"></span>${row.bot.name}</td>
      <td>${row.played}</td><td>${row.wins}</td><td>${row.draws}</td><td>${row.losses}</td>
      <td><b>${row.points}</b></td><td>${row.averageScore.toFixed(1)}</td></tr>`).join('')}
  </table>`;
}

// ---- Version comparison ----
function renderCompare() {
  const seeds = $('compareSeeds').value.split(',').map((s) => s.trim()).filter(Boolean);
  const result = compareBotVersions(
    $('compareX').value, $('compareY').value,
    ['sprint', 'marge', 'zufall-fix'], seeds.length ? seeds : ['alpha'],
  );
  const { versionX, versionY, summary, changedOrders, matches } = result;
  const diff = summary.scoreDifference;
  $('compareOut').innerHTML = `
    <div class="grid2" style="margin-top:14px">
      <div class="panel" style="margin-top:0"><h3 style="color:${versionX.color}">${versionX.name} (X)</h3>
        <div class="score">${summary.x.averageScore.toFixed(1)} <small>avg pts / duel</small></div>
        <p class="muted">${summary.x.wins}W · ${summary.x.draws}D · ${summary.x.losses}L over ${matches.length} duels</p></div>
      <div class="panel" style="margin-top:0"><h3 style="color:${versionY.color}">${versionY.name} (Y)</h3>
        <div class="score">${summary.y.averageScore.toFixed(1)} <small>avg pts / duel</small></div>
        <p class="muted">${summary.y.wins}W · ${summary.y.draws}D · ${summary.y.losses}L over ${matches.length} duels</p></div>
    </div>
    <div class="result-banner">Difference (Y − X): ${diff >= 0 ? '+' : ''}${diff.toFixed(1)} pts per duel ·
      ${changedOrders.length} orders changed result</div>
    <div class="panel changed"><h3>Orders where the result changed (same opponents, same seeds)</h3>
      <table><tr><th>OPPONENT</th><th>SEED</th><th>LEG/ORDER</th><th>SIZE/CEILING</th><th>X BID → PROFIT</th><th>Y BID → PROFIT</th></tr>
      ${changedOrders.slice(0, 40).map((row) => `<tr><td>${row.opponentName}</td><td>${row.seed}</td>
        <td>${row.leg} / ${row.index}</td><td>${row.size} / ${row.ceiling}</td>
        <td>${row.xBid ?? 'pass'} → ${row.xProfit}</td><td>${row.yBid ?? 'pass'} → ${row.yProfit}</td></tr>`).join('')}
      </table>${changedOrders.length > 40 ? `<p class="muted">…and ${changedOrders.length - 40} more changed orders.</p>` : ''}
    </div>`;
}

// ---- Wiring ----
function showScreen(name) {
  document.querySelectorAll('#tabs button').forEach((button) => {
    button.classList.toggle('active', button.dataset.screen === name);
  });
  document.querySelectorAll('.screen').forEach((screen) => {
    screen.classList.toggle('active', screen.id === `screen-${name}`);
  });
  if (name === 'arena' && arena.log) showSeedAndHash(arena.log);
  if (name === 'replay' && replay.log) showSeedAndHash(replay.log);
}

function init() {
  fillBotSelect($('arenaBotA'), params.get('a') || 'taktik-v2');
  fillBotSelect($('arenaBotB'), params.get('b') || 'marge');
  fillBotSelect($('replayBotA'), params.get('a') || 'taktik-v2');
  fillBotSelect($('replayBotB'), params.get('b') || 'marge');
  fillBotSelect($('compareX'), 'taktik-v1');
  fillBotSelect($('compareY'), 'taktik-v2');
  if (params.get('seed')) { $('arenaSeed').value = params.get('seed'); $('replaySeed').value = params.get('seed'); }

  document.querySelectorAll('#tabs button').forEach((button) => {
    button.addEventListener('click', () => showScreen(button.dataset.screen));
  });
  $('arenaNew').addEventListener('click', () => { arenaStop(); arenaNewDuel(0); });
  $('arenaRandom').addEventListener('click', () => {
    $('arenaSeed').value = String(Math.floor(Math.random() * 90000000) + 10000000);
    arenaStop(); arenaNewDuel(0);
  });
  $('arenaStep').addEventListener('click', () => { arena.step = Math.min(60, arena.step + 1); arenaRender(); });
  $('arenaBack').addEventListener('click', () => { arena.step = Math.max(0, arena.step - 1); arenaRender(); });
  $('arenaPlay').addEventListener('click', () => {
    if (arena.timer) { arenaStop(); return; }
    if (arena.step === 60) arena.step = 0;
    $('arenaPlay').textContent = '⏸ Pause';
    arena.timer = setInterval(() => {
      arena.step = Math.min(60, arena.step + 1);
      arenaRender();
      if (arena.step === 60) arenaStop();
    }, 650);
  });
  $('replayOpen').addEventListener('click', () => replayOpen(0));
  $('replayStep').addEventListener('click', () => { replay.step = Math.min(60, replay.step + 1); replayRender(); });
  $('replayBack').addEventListener('click', () => { replay.step = Math.max(0, replay.step - 1); replayRender(); });
  $('replaySlider').addEventListener('input', (event) => { replay.step = Number(event.target.value); replayRender(); });
  $('compareRun').addEventListener('click', renderCompare);
  $('botInterfaceCode').textContent = describeBotInterface();
  $('logExport').addEventListener('click', () => {
    $('logText').value = exportDuelLogJson(arena.log);
    $('logStatus').textContent = `Exported seed ${arena.log.seed}, hash ${arena.log.hash}.`;
  });
  $('logImport').addEventListener('click', () => {
    try {
      const log = importDuelLogJson($('logText').value);
      $('logStatus').textContent = `Imported and hash-verified: ${log.hash}.`;
      replayOpen(60, log);
      showScreen('replay');
    } catch (error) {
      $('logStatus').textContent = `Import refused: ${error.message}`;
    }
  });

  arenaNewDuel(Number(params.get('step') || 9));
  replayOpen(Number(params.get('replayStep') || 38));
  renderLeague();
  renderCompare();
  $('logText').value = exportDuelLogJson(arena.log);
  showScreen(params.get('screen') || 'arena');
}

init();
