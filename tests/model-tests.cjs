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
      if (selector.startsWith('#institution-selector')) return { dataset: { value: game.market } };
      if (selector.startsWith('#qa-selector') && game.qa) return { dataset: { value: game.qa } };
      return null;
    },
    getElementById(id) {
      return (game.elements && game.elements[id]) || null;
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

// ── Shipment preview (pre-send summary) ──────────────────────
// The preview shows revenue, QA cost and the payoff if the buyer accepts the
// shipment. Closed #11 relabelled that payoff from "Expected Net" to
// "Net if Accepted", because it ignores the chance of a defect.
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
equal([/Net if Accepted<\/span>\s*<span id="pre-net"/.test(html), html.includes('Expected Net')],
  [true, false], 'Preview labels the successful-shipment payoff as Net if Accepted');

function preview(market, rep, qa) {
  start(market).reputation = rep;
  game.qa = qa;
  game.elements = {};
  for (const id of ['pre-revenue', 'pre-qa-cost', 'pre-net']) game.elements[id] = { textContent: '', className: '' };
  game.updatePreSendSummary();
  const el = game.elements;
  return [el['pre-revenue'].textContent, el['pre-qa-cost'].textContent,
    el['pre-net'].textContent, el['pre-net'].className];
}

for (const [market, rep, qa, shown] of [
  ['weak', 70, 'none', ['+100 ◆', '−0 ◆', '+100 ◆', 'positive']],
  ['weak', 70, 'basic', ['+100 ◆', '−10 ◆', '+90 ◆', 'positive']],
  ['weak', 39, 'strict', ['+75 ◆', '−25 ◆', '+50 ◆', 'positive']],
  ['strong', 40, 'strict', ['+100 ◆', '−25 ◆', '+75 ◆', 'positive']],
  ['strong', 39, 'basic', ['+90 ◆', '−10 ◆', '+80 ◆', 'positive']],
  ['strong', 39, null, ['+90 ◆', '−10 ◆', '+80 ◆', 'positive']], // nothing selected: Basic QA
]) {
  equal(preview(market, rep, qa), shown, `${market} preview at reputation ${rep} with ${qa}`);
}
game.qa = undefined;

// ── Expected value of the strategy played ────────────────────
// Worked by hand from INSTITUTIONS and QA_OPTIONS with midpoint refunds and
// lawsuit costs (bazaar 45 and 50, corporate 60 and 200). Reputation follows
// the expected change each round, not the realized one, and sets the tier.
function playQA(market, choices, defectRound) {
  const state = start(market);
  choices.forEach((qa, i) => {
    if (i > 0) game.nextRound();
    if (i === defectRound) ship(qa, 0.01, 0, 0.01, 0); // 30 refund, 30 lawsuit in the bazaar
    else ship(qa, 0.99, 0, 0, 0);
  });
  return state;
}
const ten = qa => Array(10).fill(qa);

for (const [market, choices, expected, why] of [
  // Expected reputation +6.00 at medium, +6.32 once above 80 from round 3.
  // 200 + 2 × (75 − 2.2875) + 8 × (75 − 2.2625) = 927.325.
  ['weak', ten('strict'), 927, 'bazaar strict QA reaches the high tier in round 3'],
  // Reputation falls 8 a round to 38 after four rounds, then 15.68 a round and
  // clamps at 0. 200 + 4 × (100 − 18.3) + 6 × (75 − 18.6) = 865.2.
  ['weak', ten('none'), 865, 'bazaar no QA prices six rounds at the low-reputation 75'],
  // Five no-QA rounds leave reputation at 22.32; strict QA then adds 5.04 a
  // round and lifts it back to 42.48 for round 10.
  // 200 + 4 × 81.7 + 56.4 + 4 × 47.675 + 72.7125 = 846.6125.
  ['weak', ten('none').fill('strict', 5), 847, 'bazaar recovery to the medium tier in round 10'],
  // Reputation gains 1.225 a round: 79.8 at the start of round 9 is still
  // medium, 81.025 in round 10 is high. 200 + 9 × (75 − 4) + (75 − 3.2) = 910.8.
  ['strong', ten('strict'), 911, 'corporate strict QA reaches the high tier only in round 10'],
  // Reputation loses 0.7 a round and stays medium. 200 + 10 × (100 − 32) = 880.
  ['strong', ten('none'), 880, 'corporate no QA keeps full revenue'],
]) {
  playQA(market, choices);
  equal(game.computeExpectedValue(), expected, why);
}
equal(playQA('weak', ten('strict'), 0) && game.computeExpectedValue(), 927,
  'Expected value ignores a realized defect and lawsuit');

// ── End-of-game totals ───────────────────────────────────────
// Bazaar, strict QA throughout, defective in round 1 with a 30 refund and a
// 30 lawsuit (round profit 15, reputation 70 → 38). Round 2 sells at 75
// (profit 50), then eight rounds at 100 (profit 75). 200 + 15 + 50 + 600 = 865.
// Reputation climbs 8 a round from 38 and clamps at 100.
const final = playQA('weak', ten('strict'), 0);
final.personalityType = 'minimizer';
equal([final.silver, final.reputation, final.defectiveShipments, final.lawsuits],
  [865, 100, 1, 1], 'Final ledger after one defect and lawsuit');
const summary = game.buildSummaryText().split('\n');
equal(summary.slice(0, -1), [
  'EA-NASIR SIMULATION RUN',
  'Market: Ancient Bazaar',
  'Stated Philosophy: Risk Minimizer',
  'Revealed Strategy: Pure Strict QA (dominated in this regime)',
  '',
  '-- FINAL LEDGER --',
  'Final Silver: 865',
  'Final Reputation: 100',
  'Defective Shipments: 1 / 10',
  'Lawsuits Filed: 1',
  '',
  'Skill vs. Luck: You finished at 865 (Expected Value was 927).',
], 'Copied summary reports the final ledger and expected value');
equal(/^Key Lesson Triggered: ".+"$/.test(summary.at(-1)), true, 'Summary ends with a lesson title');

// A defect without a lawsuit counts as a defective shipment only.
// Bazaar basic QA: 100 revenue - 10 QA - 30 refund = 60 profit.
const noSuit = start('weak');
ship('basic', 0.01, 0, 0.5, 0);
equal([noSuit.silver, noSuit.defectiveShipments, noSuit.lawsuits], [260, 1, 0],
  'Defect without a lawsuit');
const noSuitLines = game.buildSummaryText().split('\n');
equal([noSuitLines.includes('Defective Shipments: 1 / 10'), noSuitLines.includes('Lawsuits Filed: 0'),
  noSuitLines.includes('Final Silver: 260')], [true, true, true],
  'Summary counts defects and lawsuits separately');
playQA('weak', ten('strict'), 0); // restore the 865-silver run for the skill-vs-luck checks

// Skill vs. luck: a gap under 15 silver either way is a fair sample.
function skillVsLuck(expected) {
  game.elements = { 'db-skill-luck': { innerHTML: '' } };
  game.renderSkillVsLuck(expected);
  return game.elements['db-skill-luck'].innerHTML;
}
for (const [expected, phrase] of [
  [851, 'this run was a fair sample'],
  [879, 'this run was a fair sample'],
  [850, '<strong>+15</strong> silver above'],
  [880, '<strong>-15</strong> silver below'],
  [927, '<strong>-62</strong> silver below'],
]) {
  const text = skillVsLuck(expected);
  equal([text.includes(phrase), text.includes(`expected value of <strong>${expected} ◆</strong>`),
    text.includes('You finished at <strong>865 ◆</strong>')], [true, true, true],
    `Skill vs. luck at an expected value of ${expected}`);
}

console.log(checks + ' model checks passed');
