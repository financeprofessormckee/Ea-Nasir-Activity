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

// Each defect costs base drop x market speed x the current tier's complaint
// multiplier, rounded; a good shipment gains base gain x speed. Both clamp to 0-100.
// Weak: 16 x 2 x (0.8, 1.0, 1.6) = 25.6, 32, 51.2; gain 4 x 2 = 8.
// Strong: 8 x 0.5 x (0.9, 1.0, 1.2) = 3.6, 4, 4.8; gain 3 x 0.5 = 1.5.
for (const [market, rep, drop, after] of [
  ['weak', 90, -26, 64], ['weak', 60, -32, 28], ['weak', 30, -51, 0],
  ['strong', 90, -4, 86], ['strong', 60, -4, 56], ['strong', 30, -5, 25],
]) {
  start(market).reputation = rep;
  const record = ship('none', 0, 0, 0.999, 0);
  equal([record.isDefective, record.lawsuitFiled, record.repChange, record.repAfter],
    [true, false, drop, after], market + ' defect drop at reputation ' + rep);
}
for (const [market, rep, gain, after] of [
  ['weak', 70, 8, 78], ['weak', 95, 8, 100], ['strong', 70, 2, 72], ['strong', 99, 2, 100],
]) {
  start(market).reputation = rep;
  const record = ship('strict', 0.9, 0, 0, 0);
  equal([record.repChange, record.repAfter], [gain, after],
    market + ' good shipment gain at reputation ' + rep);
}

// Debrief classification and key lesson. Each plan entry is [QA, defective];
// defects draw the lowest refund and no lawsuit.
function play(market, plan, personality) {
  const state = start(market);
  state.personalityType = personality || null;
  plan.forEach(([qa, defective], i) => {
    if (i > 0) game.nextRound();
    ship(qa, defective ? 0 : 0.9, 0, 0.999, 0);
  });
  const cls = game.classifyRevealedStrategy();
  const lesson = game.selectKeyLesson(cls, game.computeStrategyComparison());
  return [[cls.counts.none, cls.counts.basic, cls.counts.strict], cls.dominant,
    cls.cautionIndex, cls.adaptive, cls.isStatic, cls.exAnteOptimal,
    Boolean(cls.statedRevealedGap), lesson];
}
const rounds = (qa, n, defective = false) => Array.from({ length: n }, () => [qa, defective]);

for (const [label, market, plan, personality, expected] of [
  // Caution index is the mean of none = 0, basic = 1, strict = 2.
  ['Ten clean No QA rounds in the bazaar', 'weak', rounds('none', 10), null,
    [[10, 0, 0], 'none', 0, false, true, false, false, 'luckyWeak']],
  // 70 - 32 = 38 after round 1 counts as a collapse even after recovering.
  ['An early dip below 40 in the bazaar', 'weak', [['none', true], ...rounds('none', 9)], null,
    [[10, 0, 0], 'none', 0, false, true, false, false, 'deathSpiral']],
  // Raising QA without a prior defect is not adaptive; 4 of 10 is under half.
  ['Four-three-three split', 'weak',
    [...rounds('none', 4), ...rounds('basic', 3), ...rounds('strict', 3)], 'maximizer',
    [[4, 3, 3], 'mixed', 0.9, false, false, false, false, 'wrongRegime']],
  ['Raising QA right after a defect', 'weak', [['none', true], ...rounds('basic', 9)], null,
    [[1, 9, 0], 'basic', 0.9, true, false, true, false, 'bayesian']],
  // The raise to Strict comes after a clean round, so it is not adaptive.
  ['Raising QA only after a clean round', 'strong',
    [['basic', true], ['basic', false], ...rounds('strict', 8)], null,
    [[0, 2, 8], 'strict', 1.8, false, false, false, false, 'overInsurance']],
  // A caution index of exactly 1.3 is not high caution.
  ['Minimizer who mostly chose Basic', 'weak',
    [...rounds('basic', 7), ...rounds('strict', 3)], 'minimizer',
    [[0, 7, 3], 'basic', 1.3, false, false, true, true, 'statedVsRevealed']],
  ['Builder who mostly chose Basic', 'weak',
    [...rounds('basic', 7), ...rounds('strict', 3)], 'builder',
    [[0, 7, 3], 'basic', 1.3, false, false, true, false, 'internalized']],
  ['Ten Basic rounds in the bazaar', 'weak', rounds('basic', 10), 'minimizer',
    [[0, 10, 0], 'basic', 1, false, true, true, true, 'staticStrategy']],
  ['Ten Strict rounds in the bazaar', 'weak', rounds('strict', 10), null,
    [[0, 0, 10], 'strict', 2, false, true, false, false, 'reputationAsCapital']],
  ['Ten clean No QA rounds in court', 'strong', rounds('none', 10), null,
    [[10, 0, 0], 'none', 0, false, true, false, false, 'luckyBinary']],
]) {
  equal(play(market, plan, personality), expected, label);
}

console.log(checks + ' model checks passed');
