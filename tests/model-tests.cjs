'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let checks = 0;
function equal(actual, expected, message) {
  checks++;
  assert.deepEqual(actual, expected, message);
}

const game = vm.createContext({
  document: {
    addEventListener() {},
    querySelector(selector) {
      return selector.startsWith('#institution-selector') ? { dataset: { value: game.market } } : null;
    },
  },
  Math: Object.create(Math),
});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../game.js'), 'utf8'), game);
game.renderRoundScreen = game.showScreen = () => {};

function start(market) {
  game.market = market;
  game.Math.random = () => 0.5; // customer shuffle
  game.startGame();
  return vm.runInContext('state', game);
}

function ship(qa, defect, refund, lawsuit, cost) {
  const rolls = [defect, refund, lawsuit, cost];
  game.Math.random = () => {
    if (!rolls.length) throw new Error('Unexpected extra draw');
    return rolls.shift();
  };
  const record = game.resolveRound(qa);
  equal(rolls.length, 0, 'Save all four draws, even on a good shipment');
  return record;
}

// The published defect rates are strict cutoffs, with no costs beyond QA on success.
for (const [qa, cutoff, fee] of [['none', 0.40, 0], ['basic', 0.20, 10], ['strict', 0.05, 25]]) {
  start('weak');
  const good = ship(qa, cutoff, 0, 0, 0);
  equal([good.isDefective, good.qaCost, good.refund, good.lawsuitCost, good.silverAfter],
    [false, fee, 0, 0, 300 - fee], qa + ' at cutoff');

  start('weak');
  const bad = ship(qa, cutoff - 0.001, 0.999, 0.015, 0);
  equal([bad.isDefective, bad.refund, bad.lawsuitFiled, bad.silverAfter],
    [true, 60, false, 240 - fee], qa + ' just below cutoff with maximum refund');
}

for (const [rep, tier, weak, strong] of [
  [39, 'low', 75, 90], [40, 'medium', 100, 100],
  [80, 'medium', 100, 100], [81, 'high', 100, 100],
]) {
  equal(game.getRepTier(rep), tier, 'Reputation tier at ' + rep);
  for (const [market, revenue] of [['weak', weak], ['strong', strong]]) {
    start(market).reputation = rep;
    equal(game.getExpectedRevenue(), revenue, market + ' quote at ' + rep);
    const record = ship('none', 0.8, 0, 0, 0);
    equal([record.revenue, record.revenuePenalty], [revenue, 100 - revenue],
      market + ' ledger at ' + rep);
  }
}

const corporate = start('strong');
const loss = ship('strict', 0, 0.999, 0, 0.999);
// 200 opening silver + 100 revenue - 25 QA - 80 refund - 250 lawsuit.
equal([loss.silverBefore, loss.roundProfit, loss.silverAfter], [200, -255, -55],
  'Maximum corporate losses can leave negative silver');
equal([corporate.silver, corporate.reputation, corporate.defectiveShipments, corporate.lawsuits],
  [-55, 66, 1, 1], 'A lawsuit and its defect each count once');

const bazaar = start('weak');
ship('basic', 0.10, 0.5, 0.015, 0.5); // +45, reputation falls to 38
game.nextRound();
ship('strict', 0.05, 0, 0.02, 0.999); // +50, reputation recovers to 46
game.nextRound();
ship('none', 0.40, 0, 0, 0); // +100
const before = JSON.stringify(bazaar);
const comparison = game.computeStrategyComparison();
// With less inspection the second shipment incurs a 30 refund and 70 lawsuit.
// The third sale then earns only 75. Strict QA avoids both defects.
for (const [strategy, silver, reputation] of [
  ['actual', 395, 54], ['none', 305, 8], ['basic', 275, 8], ['strict', 425, 94],
]) {
  const result = comparison[strategy];
  equal([result.silver, result.reputation], [silver, reputation], strategy + ' replay');
}
equal(JSON.stringify(bazaar), before, 'Replay leaves the student ledger intact');

for (const market of ['weak', 'strong']) {
  const state = start(market);
  for (let round = 1; round <= 10; round++) {
    if (round > 1) game.nextRound();
    ship('basic', 0.20, 0, 0.09, 0);
  }
  const result = game.computeStrategyComparison();
  const finalRep = market === 'weak' ? 100 : 90;
  equal([state.history.length, state.silver, state.reputation], [10, 1100, finalRep],
    market + ' ten clean shipments at 90 silver each');
  equal(result.basic, result.actual, market + ' fixed QA reproduces the final balance');
  equal([result.strict.silver, result.strict.reputation], [950, finalRep],
    market + ' strict inspection costs 15 more per round');
  if (market === 'strong') {
    // No QA loses 90 per round, then 100 for the last two after reputation drops below 40.
    equal([result.none.silver, result.none.reputation], [-720, 28], 'Corporate replay reprices late sales');
    // Basic QA earns 90 less a 20% chance of a 60 refund and a 10% chance
    // of a 200 lawsuit conditional on that defect. Expected profit is 74 per round.
    equal(game.computeExpectedValue(), 940, 'Expected balance differs from realized good luck');
  }
}

console.log(checks + ' model checks passed');
