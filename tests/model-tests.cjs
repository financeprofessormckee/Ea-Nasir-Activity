'use strict';

// Model tests for the private Ea-Nasir build, adapted from the contributor suite
// in the public repo (PR #13). The private build adds buyer types, so each case
// pins its buyers on `state.customerOrder` and derives expected values from
// QA_OPTIONS, BUYER_TYPES and INSTITUTIONS instead of the public literals.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let checks = 0;
function equal(actual, expected, message) {
  checks++;
  // Objects built inside the vm context carry its own Object.prototype; copy
  // them into this realm so deepEqual compares values only.
  const local = v => (v !== null && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
  assert.deepEqual(local(actual), local(expected), message);
}
function ok(value, message) {
  checks++;
  assert.ok(value, message);
}

const storage = new Map();
const game = vm.createContext({
  document: {
    addEventListener() {},
    getElementById() { return null; },
    querySelectorAll() { return []; },
    querySelector(selector) {
      return selector.startsWith('#institution-selector') ? { dataset: { value: game.market } } : null;
    },
  },
  window: {},
  localStorage: {
    getItem: key => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => { storage.set(key, String(value)); },
  },
  Math: Object.create(Math),
});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../game.js'), 'utf8'), game);
game.renderRoundScreen = game.showScreen = game.renderOutcomeScreen = game.renderDebriefScreen = () => {};

const QA = vm.runInContext('QA_OPTIONS', game);
const BUYERS = vm.runInContext('BUYER_TYPES', game);
const INST = vm.runInContext('INSTITUTIONS', game);
const START_SILVER = vm.runInContext('STARTING_SILVER', game);
const START_REP = vm.runInContext('STARTING_REP', game);
const ROUNDS = vm.runInContext('TOTAL_ROUNDS', game);
const TYPES = Object.keys(BUYERS);

// ── Reference model, written from the rules rather than from game.js ──
const tierOf = rep => (rep > 80 ? 'high' : rep >= 40 ? 'medium' : 'low');
const mult = (type, market) => BUYERS[type].mult[market];
const roll = (r, [lo, hi]) => lo + Math.floor(r * (hi - lo + 1));
const clampRep = rep => Math.max(0, Math.min(100, rep));
const revenueOf = (market, type, tier) =>
  Math.round((tier === 'low' ? INST[market].revenueLowRep : INST[market].revenueBase) * mult(type, market).revenue);
const chanceOf = (market, type, tier) => Math.min(1, INST[market].lawsuitProb[tier] * mult(type, market).lawsuitProb);
const repMove = (market, type, tier, defective) => {
  const c = INST[market], m = mult(type, market);
  return defective
    ? -Math.round(c.repDropBase * c.repSpeedMult * c.complaintMult[tier] * m.repDrop)
    : Math.round(c.repGainBase * c.repSpeedMult * m.repGain);
};

function refOutcome(market, type, qaKey, rep, [d, r, l, k]) {
  const c = INST[market], m = mult(type, market), tier = tierOf(rep);
  const revenue = revenueOf(market, type, tier);
  const isDefective = d < QA[qaKey].defectProb;
  const refund = isDefective ? Math.round(roll(r, c.refundRange) * m.refund) : 0;
  const lawsuitFiled = isDefective && l < chanceOf(market, type, tier);
  const lawsuitCost = lawsuitFiled ? Math.round(roll(k, c.lawsuitCostRange) * m.lawsuitCost) : 0;
  return { revenue, isDefective, refund, lawsuitFiled, lawsuitCost,
           repChange: repMove(market, type, tier, isDefective),
           profit: revenue - QA[qaKey].cost - refund - lawsuitCost };
}

// Fold a played game under one fixed QA choice, using its recorded draws.
function refReplay(market, history, qaKey) {
  let silver = START_SILVER, rep = START_REP, defects = 0;
  for (const h of history) {
    const o = refOutcome(market, h.buyerType, qaKey, rep,
      [h.defectRoll, h.refundRoll, h.lawsuitOccursRoll, h.lawsuitCostRoll]);
    silver += o.profit;
    rep = clampRep(rep + o.repChange);
    if (o.isDefective) defects++;
  }
  return { silver, reputation: rep, defects };
}

// Expected final silver by enumerating every defect path (lawsuits move no
// reputation, so only defects branch). Independent of the game's tier-weight map.
function refExpected(market, history) {
  const c = INST[market];
  const meanOf = ([lo, hi], s) => {
    let t = 0;
    for (let a = lo; a <= hi; a++) t += Math.round(a * s);
    return t / (hi - lo + 1);
  };
  let total = 0;
  (function walk(i, rep, silver, p) {
    if (i === history.length) { total += p * silver; return; }
    const h = history[i], m = mult(h.buyerType, market), q = QA[h.qaKey], tier = tierOf(rep);
    const base = silver + revenueOf(market, h.buyerType, tier) - q.cost;
    const loss = meanOf(c.refundRange, m.refund) + chanceOf(market, h.buyerType, tier) * meanOf(c.lawsuitCostRange, m.lawsuitCost);
    walk(i + 1, clampRep(rep + repMove(market, h.buyerType, tier, false)), base, p * (1 - q.defectProb));
    walk(i + 1, clampRep(rep + repMove(market, h.buyerType, tier, true)), base - loss, p * q.defectProb);
  })(0, START_REP, START_SILVER, 1);
  return Math.round(total);
}

// ── Harness ──
// `buyers` pins the customer order; a short list is padded with its last type.
function start(market, buyers) {
  game.market = market;
  game.Math.random = () => 0.5; // customer shuffle
  game.startGame();
  const state = vm.runInContext('state', game);
  if (buyers) {
    const list = [].concat(buyers);
    state.customerOrder = Array.from({ length: ROUNDS },
      (_, i) => ({ type: list[Math.min(i, list.length - 1)], text: '' }));
  }
  return state;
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

// ── The real customer draw always includes both extremes ──
for (const market of ['weak', 'strong']) {
  const order = start(market).customerOrder;
  equal(order.length, ROUNDS, market + ' customer order fills the season');
  ok(order.some(o => o.type === 'palace') && order.some(o => o.type === 'foreign'),
    market + ' customer order meets a Palace and a Foreign buyer');
}

// ── Published defect rates are strict cutoffs, for every buyer ──
// The lawsuit roll sits exactly on the buyer's penalty chance, which is also strict.
for (const market of ['weak', 'strong']) {
  const c = INST[market];
  for (const type of TYPES) {
    const m = mult(type, market), tier = tierOf(START_REP);
    const revenue = revenueOf(market, type, tier);
    for (const [qa, { defectProb: cutoff, cost: fee }] of Object.entries(QA)) {
      start(market, type);
      const good = ship(qa, cutoff, 0, 0, 0);
      equal([good.isDefective, good.qaCost, good.refund, good.lawsuitCost, good.silverAfter],
        [false, fee, 0, 0, START_SILVER + revenue - fee], [market, type, qa, 'at cutoff'].join(' '));

      start(market, type);
      const maxRefund = Math.round(c.refundRange[1] * m.refund);
      const bad = ship(qa, cutoff - 0.001, 0.999, chanceOf(market, type, tier), 0);
      equal([bad.isDefective, bad.refund, bad.lawsuitFiled, bad.silverAfter],
        [true, maxRefund, false, START_SILVER + revenue - fee - maxRefund],
        [market, type, qa, 'just below cutoff with maximum refund'].join(' '));
    }
  }
}

// ── Tier boundaries 39/40/80/81 and the low-tier revenue cut ──
for (const [rep, tier] of [[39, 'low'], [40, 'medium'], [80, 'medium'], [81, 'high']]) {
  equal(game.getRepTier(rep), tier, 'Reputation tier at ' + rep);
  for (const market of ['weak', 'strong']) {
    for (const type of TYPES) {
      const full = revenueOf(market, type, 'high');
      const revenue = revenueOf(market, type, tier);
      if (tier === 'low') ok(revenue < full, [market, type, 'low tier cuts revenue'].join(' '));
      else equal(revenue, full, [market, type, 'full revenue at', rep].join(' '));
      start(market, type).reputation = rep;
      equal(game.getExpectedRevenue(), revenue, [market, type, 'quote at', rep].join(' '));
      const record = ship('none', 0.8, 0, 0, 0);
      equal([record.revenue, record.revenuePenalty], [revenue, full - revenue],
        [market, type, 'ledger at', rep].join(' '));
    }
  }
}

// ── Each buyer's multipliers really change the outcome ──
// Compared with the unscaled institution value a guild-neutral buyer would face.
const inert = [];
for (const market of ['weak', 'strong']) {
  const c = INST[market], tier = tierOf(START_REP);
  for (const type of TYPES) {
    const m = mult(type, market);
    let changed = 0;
    const tag = (key) => [market, type, key, 'multiplier'].join(' ');
    // The game must apply the scaled value; whether that differs from the base
    // is a property of the constants, so a rounding-inert multiplier is noted, not hidden.
    const effect = (key, actual, scaled, base) => {
      equal(actual, scaled, tag(key));
      if (scaled !== base) changed++;
      else inert.push(tag(key) + ' (' + m[key] + ') rounds to the base value ' + base);
    };

    if (m.revenue !== 1) {
      start(market, type);
      const r = ship('strict', 0.999, 0, 0, 0);
      effect('revenue', r.revenue, Math.round(c.revenueBase * m.revenue), c.revenueBase);
    }
    if (m.refund !== 1) {
      start(market, type);
      const r = ship('none', 0, 0.999, 0.999, 0);
      effect('refund', r.refund, Math.round(c.refundRange[1] * m.refund), c.refundRange[1]);
    }
    if (m.lawsuitProb !== 1) {
      // A roll between the base chance and the buyer's chance: the buyer flips the result.
      const base = c.lawsuitProb[tier], scaled = chanceOf(market, type, tier), between = (base + scaled) / 2;
      start(market, type);
      const r = ship('none', 0, 0, between, 0);
      effect('lawsuitProb', r.lawsuitFiled, between < scaled, between < base);
    }
    if (m.lawsuitCost !== 1) {
      start(market, type);
      const r = ship('none', 0, 0, 0, 0.999);
      equal(r.lawsuitFiled, true, tag('lawsuit cost') + ' case files a lawsuit');
      effect('lawsuitCost', r.lawsuitCost, Math.round(c.lawsuitCostRange[1] * m.lawsuitCost), c.lawsuitCostRange[1]);
    }
    if (m.repDrop !== 1) {
      start(market, type);
      const r = ship('none', 0, 0, 0.999, 0);
      effect('repDrop', r.repChange, repMove(market, type, tier, true),
        -Math.round(c.repDropBase * c.repSpeedMult * c.complaintMult[tier]));
    }
    if (m.repGain !== 1) {
      start(market, type);
      const r = ship('none', 0.999, 0, 0, 0);
      effect('repGain', r.repChange, repMove(market, type, tier, false),
        Math.round(c.repGainBase * c.repSpeedMult));
    }
    ok(changed > 0, market + ' ' + type + ' differs from the base institution somewhere');
  }
}

// ── Negative silver, and a lawsuit and its defect each counted once ──
{
  const market = 'strong', type = 'palace', c = INST[market], m = mult(type, market);
  const corporate = start(market, type);
  const loss = ship('strict', 0, 0.999, 0, 0.999);
  const revenue = revenueOf(market, type, tierOf(START_REP));
  const profit = revenue - QA.strict.cost - Math.round(c.refundRange[1] * m.refund)
    - Math.round(c.lawsuitCostRange[1] * m.lawsuitCost);
  ok(START_SILVER + profit < 0, 'This case is meant to end below zero');
  equal([loss.silverBefore, loss.roundProfit, loss.silverAfter], [START_SILVER, profit, START_SILVER + profit],
    'Maximum corporate losses can leave negative silver');
  equal([corporate.silver, corporate.reputation, corporate.defectiveShipments, corporate.lawsuits],
    [START_SILVER + profit, START_REP + repMove(market, type, tierOf(START_REP), true), 1, 1],
    'A lawsuit and its defect each count once');
}

// ── Three-round bazaar replay across buyer types ──
{
  const market = 'weak';
  const bazaar = start(market, ['temple', 'palace', 'foreign']);
  ship('basic', 0.10, 0.5, 0.015, 0.5);
  game.nextRound();
  ship('strict', 0.05, 0, 0.02, 0.999);
  game.nextRound();
  ship('none', 0.40, 0, 0, 0);
  const before = JSON.stringify(bazaar);
  const comparison = game.computeStrategyComparison();
  for (const qa of Object.keys(QA)) {
    equal(comparison[qa], refReplay(market, bazaar.history, qa), qa + ' replay');
  }
  equal(comparison.actual, { silver: bazaar.silver, reputation: bazaar.reputation, defects: bazaar.defectiveShipments },
    'Actual column reports the student ledger');
  equal(comparison.strict.defects, 0, 'Strict QA avoids every defect in this world');
  ok(comparison.none.defects > comparison.actual.defects, 'Less inspection turns up more defects');
  equal(JSON.stringify(bazaar), before, 'Replay leaves the student ledger intact');
}

// ── Ten clean rounds with ordinary merchants, then a full drawn season ──
for (const market of ['weak', 'strong']) {
  const state = start(market, 'guild');
  for (let round = 1; round <= ROUNDS; round++) {
    if (round > 1) game.nextRound();
    ship('basic', 0.20, 0, 0.09, 0);
  }
  const result = game.computeStrategyComparison();
  const perRound = revenueOf(market, 'guild', 'high') - QA.basic.cost;
  const finalRep = clampRep(START_REP + ROUNDS * repMove(market, 'guild', 'medium', false));
  equal([state.history.length, state.silver, state.reputation],
    [ROUNDS, START_SILVER + ROUNDS * perRound, finalRep], market + ' ten clean shipments');
  equal(result.basic, result.actual, market + ' fixed QA reproduces the final balance');
  equal([result.strict.silver, result.strict.reputation],
    [state.silver - ROUNDS * (QA.strict.cost - QA.basic.cost), finalRep],
    market + ' strict inspection costs the QA difference each round');
  equal(result.none, refReplay(market, state.history, 'none'), market + ' no-QA replay reprices late sales');
  const expected = game.computeExpectedValue();
  equal(expected, refExpected(market, state.history), market + ' expected balance matches path enumeration');
  ok(expected !== state.silver, market + ' expected balance differs from realized good luck');
}

for (const market of ['weak', 'strong']) {
  const state = start(market); // the game's own shuffled customer order
  const draws = [0.03, 0.31, 0.62, 0.17, 0.88, 0.45, 0.12, 0.73, 0.26, 0.58];
  const plan = ['none', 'basic', 'strict', 'none', 'basic', 'none', 'strict', 'basic', 'none', 'basic'];
  for (let round = 1; round <= ROUNDS; round++) {
    if (round > 1) game.nextRound();
    const d = draws[round - 1];
    ship(plan[round - 1], d, (d * 7) % 1, (d * 3) % 0.2, (d * 11) % 1);
  }
  const before = JSON.stringify(state);
  const result = game.computeStrategyComparison();
  equal(state.history.map(h => h.buyerType), state.customerOrder.map(o => o.type),
    market + ' records the buyer each round');
  const ledger = state.history.reduce((s, h) => {
    const o = refOutcome(market, h.buyerType, h.qaKey, s.rep, [h.defectRoll, h.refundRoll, h.lawsuitOccursRoll, h.lawsuitCostRoll]);
    return { silver: s.silver + o.profit, rep: clampRep(s.rep + o.repChange) };
  }, { silver: START_SILVER, rep: START_REP });
  equal([state.silver, state.reputation], [ledger.silver, ledger.rep], market + ' mixed season ledger');
  equal(state.defectiveShipments, state.history.filter(h => h.isDefective).length, market + ' defects counted once');
  equal(state.lawsuits, state.history.filter(h => h.lawsuitFiled).length, market + ' lawsuits counted once');
  for (const qa of Object.keys(QA)) {
    equal(result[qa], refReplay(market, state.history, qa), market + ' mixed season ' + qa + ' replay');
  }
  equal(game.computeExpectedValue(), refExpected(market, state.history), market + ' mixed season expected balance');
  equal(JSON.stringify(state), before, market + ' mixed season replay leaves the ledger intact');
}

// ── Debrief: strategy classification and lesson order ──
// Ports the intent of public PRs #14 and #15 to the buyer-type build. Each
// plan entry is [qa, buyer, defective, lawsuit]; a defect draws 0.01 (below
// every QA level's defect rate) and the lowest refund.
function season(market, plan, personality) {
  const state = start(market, plan.map(p => p[1]));
  state.personalityType = personality || null;
  plan.forEach(([qa, , defective, lawsuit], i) => {
    if (i > 0) game.nextRound();
    ship(qa, defective ? 0.01 : 0.99, 0, lawsuit ? 0 : 0.999, 0);
  });
  const cls = game.classifyRevealedStrategy();
  return { state, cls, lessons: game.lessonCandidates(cls, game.computeStrategyComparison()) };
}
const same10 = (qa, buyer) => Array.from({ length: ROUNDS }, () => [qa, buyer, false, false]);
const alternate = (qaA, buyerA, qaB, buyerB) =>
  Array.from({ length: ROUNDS }, (_, i) => (i % 2 ? [qaB, buyerB, false, false] : [qaA, buyerA, false, false]));

{
  // Ten clean No QA rounds with the Merchant: reputation only rises.
  const { cls, lessons } = season('weak', same10('none', 'guild'));
  equal([cls.counts, cls.dominant, cls.cautionIndex, cls.adaptive, cls.isStatic, cls.exAnteOptimal,
    Boolean(cls.statedRevealedGap), cls.counterpartyAware],
    [{ none: 10, basic: 0, strict: 0 }, 'none', 0, false, true, false, false, false],
    'Bazaar clean No QA season classification');
  equal(lessons, ['luckyWeak', 'staticStrategy', 'wrongRegime'], 'Bazaar clean No QA season lessons');
}
{
  // One Merchant defect at 70 costs 16 x 2 x 1.25 = 40 reputation, so 30 is a collapse.
  const { state, lessons } = season('weak', [['none', 'guild', true, false], ...same10('none', 'guild').slice(1)]);
  equal(state.history[0].repAfter, 30, 'A Merchant defect at 70 leaves 30 in the bazaar');
  equal(lessons, ['deathSpiral', 'staticStrategy', 'wrongRegime'], 'An early dip below 40 is a death spiral');
}
{
  // Raising QA right after a defect is adaptive and outranks the caution lessons.
  const { cls, lessons } = season('weak', [['none', 'guild', true, false], ...same10('basic', 'guild').slice(1)]);
  equal([cls.counts, cls.dominant, cls.cautionIndex, cls.adaptive, cls.exAnteOptimal],
    [{ none: 1, basic: 9, strict: 0 }, 'basic', 0.9, true, true], 'Raise after a defect classification');
  equal(lessons, ['bayesian', 'internalized'], 'Raise after a defect lessons');
}
{
  const minimizer = season('weak', same10('strict', 'guild'), 'minimizer');
  equal(minimizer.lessons, ['reputationAsCapital', 'staticStrategy', 'wrongRegime'],
    'Bazaar strict season as a stated minimizer');
  const maximizer = season('weak', same10('strict', 'guild'), 'maximizer');
  equal(maximizer.lessons, ['reputationAsCapital', 'staticStrategy', 'statedVsRevealed', 'wrongRegime'],
    'Bazaar strict season as a stated maximizer adds the stated-vs-revealed lesson');
  equal(season('weak', same10('basic', 'guild'), 'builder').lessons, ['staticStrategy', 'internalized'],
    'Bazaar Basic season as a stated builder');
}
{
  equal(season('strong', same10('strict', 'guild')).lessons, ['overInsurance', 'staticStrategy', 'wrongRegime'],
    'Corporate strict season is over-insurance');
  equal(season('strong', same10('none', 'guild')).lessons, ['luckyBinary', 'staticStrategy', 'wrongRegime'],
    'Corporate clean No QA season is the lucky side of a binary risk');
  // Networked buyer at medium: 0.15 x 1.0 chance of a penalty, and the lawsuit draw is 0.
  const sued = season('strong', [['none', 'guild', true, true], ...same10('none', 'guild').slice(1)]);
  equal([sued.state.lawsuits, sued.lessons], [1, ['formalLiability', 'staticStrategy', 'wrongRegime']],
    'A corporate penalty makes formal liability the lesson');
}

// Counterparty-aware: palace and temple orders inspected at least one full QA
// level harder, on average, than foreign ones. On a 5-5 tie the earlier key
// ('none') is the dominant choice, as classifyRevealedStrategy scans in order.
for (const [label, plan, aware, lessons] of [
  ['Strict for the palace, none for the foreigner', alternate('strict', 'palace', 'none', 'foreign'),
    true, ['counterpartyAware', 'wrongRegime']],
  // Caution index 0.5 is also low caution, so the market's low-caution lesson follows.
  ['Basic for the palace, none for the foreigner (exactly one level)', alternate('basic', 'palace', 'none', 'foreign'),
    true, { weak: ['counterpartyAware', 'luckyWeak', 'wrongRegime'],
            strong: ['counterpartyAware', 'luckyBinary', 'wrongRegime'] }],
  ['Strict for the temple, none for the foreigner', alternate('strict', 'temple', 'none', 'foreign'),
    true, ['counterpartyAware', 'wrongRegime']],
  ['Basic for both', alternate('basic', 'palace', 'basic', 'foreign'),
    false, ['staticStrategy', 'internalized']],
  ['Strict for the palace, no foreign buyers', alternate('strict', 'palace', 'none', 'guild'),
    false, ['wrongRegime']],
]) {
  for (const market of ['weak', 'strong']) {
    const { cls, lessons: got } = season(market, plan);
    equal([cls.counterpartyAware, got], [aware, Array.isArray(lessons) ? lessons : lessons[market]],
      market + ': ' + label);
  }
}
{
  // A foreign defect followed by a strict palace order is also "adaptive";
  // counterparty awareness still comes first.
  const plan = alternate('strict', 'palace', 'none', 'foreign');
  plan[1] = ['none', 'foreign', true, false];
  const { cls, lessons } = season('weak', plan);
  equal([cls.adaptive, lessons], [true, ['counterpartyAware', 'bayesian', 'wrongRegime']],
    'Counterparty awareness outranks Bayesian updating');
  for (const market of ['weak', 'strong']) {
    const r = season(market, alternate('strict', 'palace', 'none', 'foreign'));
    const body = game.fillLesson('counterpartyAware', r.cls);
    const names = [game.buyerInfo('palace').label, game.buyerInfo('temple').label, game.buyerInfo('foreign').label];
    ok(names.every(n => body.includes(n)) && !/[{}]/.test(body),
      market + ' counterparty lesson names ' + names.join(', ') + ' and leaves no placeholder');
  }
}

// ── Copied summary text ──
{
  // Bazaar Merchant, No QA defect in round 1 (refund 30, reputation 70 -> 30),
  // then Basic QA: round 2 sells at the low-reputation 75, rounds 3-10 at 100.
  // Silver: 70 + 65 + 8 x 90 = 855 over the start. Reputation climbs 10 a round from 30 to 100.
  const { state } = season('weak', [['none', 'guild', true, false], ...same10('basic', 'guild').slice(1)], 'builder');
  equal([state.silver, state.reputation], [START_SILVER + 855, 100], 'Hand-worked bazaar recovery ledger');
  equal(game.buildSummaryText().split('\n'), [
    'CUNEIFORM CAPITALISM SIMULATION RUN',
    'Market: Ancient Bazaar',
    'Stated Philosophy: Reputation Builder',
    'Revealed Strategy: Pure Basic QA',
    '',
    '-- FINAL LEDGER --',
    'Final Silver: ' + (START_SILVER + 855),
    'Final Reputation: 100',
    'Defective Shipments: 1 / 10',
    'Additional Penalties: 0',
    'Buyers Served: 10 ' + game.buyerInfo('guild').label,
    '',
    `You finished with ${START_SILVER + 855} silver. With the same buyers and QA choices, fresh rolls average ${refExpected('weak', state.history)} silver.`,
    'Key Lesson Triggered: "Bayesian updating in practice"',
  ], 'Copied summary for the bazaar recovery');

  // Skill vs. luck panel for the same season.
  const panel = { innerHTML: '' };
  const getById = game.document.getElementById;
  game.document.getElementById = id => (id === 'db-skill-luck' ? panel : null);
  const render = expected => { game.renderSkillVsLuck(expected); return panel.innerHTML; };
  const expected = refExpected('weak', state.history);
  const shown = render(expected);
  ok(shown.includes(`<strong id="db-expected-silver">${expected}</strong>`) &&
     shown.includes(`You finished with <strong>${state.silver} silver</strong>`),
    'Skill vs. luck shows the expected and realized silver');
  // 0.40 + 9 x 0.20 = 2.2 expected defects.
  ok(shown.includes('about <strong>2.2</strong> defective shipments in 10 rounds') &&
     shown.includes('You had <strong>1</strong>.'), 'Skill vs. luck compares expected and actual defects');
  ok(render(state.silver).includes('matched the average to the nearest silver'), 'Zero gap reads as a match');
  ok(render(state.silver - 12).includes('<strong>12 silver above the average</strong>'), 'Positive gap reads as above');
  ok(render(state.silver + 12).includes('<strong>12 silver below the average</strong>'), 'Negative gap reads as below');
  game.document.getElementById = getById;

  // Mixed buyers are counted in the order first served; no stated philosophy line.
  season('weak', alternate('strict', 'palace', 'none', 'foreign'));
  const lines = game.buildSummaryText().split('\n');
  equal([lines[2], lines[9]],
    ['Revealed Strategy: Pure No QA',
     'Buyers Served: 5 ' + game.buyerInfo('palace').label + ', 5 ' + game.buyerInfo('foreign').label],
    'Summary without a stated philosophy lists both buyers');
}

// ── Shipment preview ──
{
  const els = {};
  const fake = () => {
    const classes = new Set();
    return { textContent: '', className: '', classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), has: c => classes.has(c) } };
  };
  const getById = game.document.getElementById, query = game.document.querySelector;
  game.document.getElementById = id => (els[id] ??= fake());
  for (const [market, buyer, rep, qa, shown, why] of [
    // Palace at 70: 100 x 1.25 = 125, Strict costs 25.
    ['weak', 'palace', 70, 'strict', ['+125 ◆', '−25 ◆', '+100 ◆', 'positive', '5%', true], 'bazaar palace at full price'],
    // Foreign at 30: low-reputation 75 x 0.9 = 67.5, rounded to 68.
    ['weak', 'foreign', 30, 'none', ['+68 ◆', '−0 ◆', '+68 ◆', 'positive', '40%', false], 'bazaar foreigner below 40'],
    // Regulated at 39: 90 x 1.1 = 99.
    ['strong', 'temple', 39, 'strict', ['+99 ◆', '−25 ◆', '+74 ◆', 'positive', '5%', false], 'corporate regulated buyer below 40'],
    // Networked at exactly 40 is medium; nothing selected means Basic QA.
    ['strong', 'guild', 40, null, ['+100 ◆', '−10 ◆', '+90 ◆', 'positive', '20%', true], 'corporate default Basic QA at 40'],
  ]) {
    start(market, [buyer]).reputation = rep;
    game.document.querySelector = sel =>
      (sel.startsWith('#qa-selector') && qa ? { dataset: { value: qa } } : query(sel));
    game.updatePreSendSummary();
    equal([els['pre-revenue'].textContent, els['pre-qa-cost'].textContent, els['pre-net'].textContent,
      els['pre-net'].className, els['pre-defect'].textContent, els['pre-low-note'].classList.has('hidden')],
      shown, 'Preview: ' + why);
  }
  game.document.getElementById = getById;
  game.document.querySelector = query;
}

// ── Strategy labels and lessons at their cutoffs ──
{
  const labels = vm.runInContext('STRATEGY_LABEL', game);
  const clean = (qa, n) => same10(qa, 'guild').slice(0, n);
  const defect = qa => [qa, 'guild', true, false];
  for (const [label, market, plan, personality, shape, lessons] of [
    // No level reaches 5 of the 10 rounds. Caution is (4 x 0 + 3 x 1 + 3 x 2) / 10 = 0.9.
    ['Four-three-three split', 'weak', [...clean('none', 4), ...clean('basic', 3), ...clean('strict', 3)],
      'maximizer', ['mixed', 0.9, false], ['wrongRegime']],
    // A caution index of 0.7 is not low and 1.3 is not high, but 1.4 is.
    ['Three None and seven Basic', 'weak', [...clean('none', 3), ...clean('basic', 7)],
      null, ['basic', 0.7, false], ['internalized']],
    ['Seven Basic and three Strict', 'weak', [...clean('basic', 7), ...clean('strict', 3)],
      'minimizer', ['basic', 1.3, false], ['statedVsRevealed', 'internalized']],
    // Raising QA after a clean round is not adaptive, whatever happened earlier.
    ['A defect, then a raise after clean rounds', 'strong',
      [defect('basic'), ...clean('basic', 1), ...clean('none', 2), ...clean('strict', 6)],
      null, ['strict', 1.4, false], ['overInsurance', 'wrongRegime']],
    // 70 + 10 = 80, and a Merchant defect there takes 40. A low of exactly 40 is not a collapse.
    ['A fall to exactly 40', 'weak', [...clean('none', 1), defect('none'), ...clean('none', 8)],
      null, ['none', 0, false], ['luckyWeak', 'staticStrategy', 'wrongRegime']],
  ]) {
    const { cls, lessons: got } = season(market, plan, personality);
    equal([cls.dominant, cls.cautionIndex, cls.adaptive, got], [...shape, lessons], label);
    ok(game.buildSummaryText().includes(labels[shape[0]]), label + ' in the copied summary');
  }
}

// ── The orders a season deals, and the best fixed rule against them ──
// The "Best fixed choice on average" badge and two lessons rest on the constant EX_ANTE_OPTIMAL.
// Deal 50 seasons with the game's own shuffle (seeded, so always the same ones) and average each
// rule's expected silver, which is checked against every defect path above.
{
  const claimed = vm.runInContext('EX_ANTE_OPTIMAL', game);
  const texts = vm.runInContext('FLAVOR_TEXTS', game);
  let seed = 1;
  for (const market of ['weak', 'strong']) {
    const state = start(market);
    const { general, finale } = texts[market];
    game.Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const seasons = Array.from({ length: 50 }, () => game.drawCustomerOrder(market));
    ok(seasons.every(orders => new Set(orders).size === ROUNDS && finale.includes(orders.at(-1)) &&
      ['palace', 'foreign'].every(type => orders.slice(0, -1).some(o => o.type === type))),
      market + ' seasons repeat no order, meet both extremes and end on a closing order');
    equal(new Set(seasons.flat()).size, general.length + finale.length, market + ' seasons use every order sooner or later');
    const average = qaKey => seasons.reduce((sum, orders) => {
      state.history = orders.map(o => ({ qaKey, buyerType: o.type }));
      return sum + game.computeExpectedValue() / seasons.length;
    }, 0);
    const [best] = Object.keys(QA).map(qa => ({ qa, silver: average(qa) })).sort((a, b) => b.silver - a.silver);
    equal(best.qa, claimed[market], market + ' best fixed choice on average');
  }
}

// ── A stand-in for the page ──
// The checks above switch the four screen functions off. From here on game.js runs with them on,
// against the ids, buttons and option cards of index.html. Pressing a button runs the onclick
// written there, so a renamed id or handler fails here as it would in class. The checks compare
// figures and structure, not sentences, so rewording a sentence does not break them.
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const script = fs.readFileSync(path.join(__dirname, '../game.js'), 'utf8');

class Element {
  constructor(tag, markup = '') {
    this.tag = tag;
    this.nodes = [];
    this.style = {};
    this.attributes = {};
    for (const [, name, value = ''] of markup.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) this.attributes[name] = value;
    this.className = this.attributes.class ?? '';
    this.dataset = { value: this.attributes['data-value'] };
  }
  get classList() {
    const contains = name => this.className.split(' ').includes(name);
    const toggle = (name, on = !contains(name)) => {
      this.className = this.className.split(' ').filter(c => c && c !== name).concat(on ? name : []).join(' ');
    };
    return { contains, toggle, add: name => toggle(name, true), remove: name => toggle(name, false) };
  }
  get textContent() { return this.nodes.map(n => (n instanceof Element ? n.textContent : n)).join(''); }
  set textContent(text) { this.nodes = [String(text)]; }
  set innerHTML(markup) {
    this.nodes = [];
    const open = [this];
    for (const [, end, tag, attributes, text] of markup.matchAll(/<(\/?)(\w+)([^>]*)>([^<]*)/g)) {
      if (end) open.pop();
      else {
        const child = open.at(-1).appendChild(new Element(tag, attributes));
        if (!['br', 'hr', 'img', 'link', 'meta'].includes(tag)) open.push(child);
      }
      open.at(-1).nodes.push(text);
    }
  }
  appendChild(child) { child.parent = this; this.nodes.push(child); return child; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  querySelectorAll(selector) { // understands '.class.class' and '#id .class.class'
    const [, id, classes] = selector.match(/^(?:#([\w-]+) )?\.([\w.-]+)$/) ?? [];
    if (!classes) return [];
    const scope = id ? inside(this).find(el => el.attributes.id === id) : this;
    return inside(scope).filter(el => classes.split('.').every(name => el.classList.contains(name)));
  }
  focus() {}
}
const inside = el => el.nodes.flatMap(n => (n instanceof Element ? [n, ...inside(n)] : []));
const shown = el => !el || (!el.hidden && el.style.display !== 'none' && !el.classList.contains('hidden') &&
  (!el.classList.contains('screen') || el.classList.contains('active')) && shown(el.parent));
// The text a student can see in an element: like textContent, without the hidden parts.
const visible = el => (shown(el) ? el.nodes.map(n => (n instanceof Element ? visible(n) : n)).join('') : '');
const words = el => visible(el).replace(/\s+/g, ' ').trim();

// Opens index.html in a new browser tab. `saves` plays the part of localStorage.
function openPage(saves = new Map()) {
  const root = new Element('document');
  root.innerHTML = html;
  const ids = new Map(inside(root).map(el => [el.attributes.id, el]));
  const onLoad = [];
  const tab = vm.createContext({
    document: {
      getElementById: id => ids.get(id) ?? null,
      querySelector: selector => root.querySelectorAll(selector)[0] ?? null,
      querySelectorAll: selector => root.querySelectorAll(selector),
      createElement: tag => new Element(tag),
      createElementNS: (namespace, tag) => new Element(tag),
      addEventListener(type, run) { if (type === 'DOMContentLoaded') onLoad.push(run); },
    },
    window: { scrollTo() {} },
    localStorage: { getItem: key => saves.get(key) ?? null, setItem(key, value) { saves.set(key, value); } },
    Math: Object.create(Math),
  });
  vm.runInContext(script, tab);
  onLoad.forEach(run => run());
  return {
    tab,
    get state() { return vm.runInContext('state', tab); },
    element: id => ids.get(id),
    text: id => words(ids.get(id)),
    everything: () => words(root),
    choose: value => vm.runInContext(inside(root).find(el => el.dataset.value === value).attributes.onclick, tab),
    press(onclick) { // whatever the button's label says
      assert.ok(inside(root).some(el => el.tag === 'button' && el.attributes.onclick === onclick && shown(el)), 'A visible button runs ' + onclick);
      vm.runInContext(onclick, tab);
    },
  };
}

// Starts a game in which every order comes from the same kind of buyer.
const SAME_ORDER = 'Ten of the same.';
function begin(page, market, type) {
  page.tab.drawCustomerOrder = () => Array(ROUNDS).fill({ type, text: SAME_ORDER });
  page.choose(market);
  page.press('startGame()');
}
function send(page, rolls) {
  const left = [...rolls];
  page.tab.Math.random = () => left.shift();
  page.press('sendShipment()');
}

// Figures as a student reads them, with their signs. A hidden row gives none.
const signed = n => (n < 0 ? '' : '+') + n;
const figuresIn = text => (text.replaceAll('−', '-').match(/[+-]?\d+(\.\d+)?%?/g) ?? []).join(' ');
const figures = (page, ...ids) => ids.map(id => figuresIn(page.text(id))).filter(Boolean).join(' ');
const numbers = text => (text.match(/\d+(\.\d+)?/g) ?? []).map(Number);
const resultScreen = page => ({
  rows: figures(page, 'ld-revenue', 'ld-rev-penalty', 'ld-qa-cost', 'ld-refund', 'ld-lawsuit'),
  profit: figures(page, 'ld-total'),
  reputation: figures(page, 'rep-before', 'rep-after', 'rep-delta'),
});
// One line per row: its highlights and badges, then defects, final silver and final reputation.
const whatIfTable = page => inside(page.element('db-strategy-table')).filter(el => el.tag === 'tr').slice(1).map(row => {
  const [, ...cells] = inside(row).filter(el => el.tag === 'td');
  const badges = row.querySelectorAll('.badge').map(badge => badge.className.replace('badge ', ''));
  return [row.className, ...badges, ...cells.map(cell => figuresIn(words(cell)))].filter(Boolean).join(' ');
});

// ── One Bazaar season, worked by hand ──
// Ten Merchant orders. A sale brings 100, less 25 while reputation is below 40. The refund rolls
// 0.5 and 0.999 over 30-60 come to 45 and 60; a claim roll of 0 over 30-70 comes to 30. A clean
// delivery adds 4 x 2 x 1.25 = 10 reputation. A defect at 70 takes 16 x 2 x 1.25 = 40, and below 40
// it takes 64, but reputation stops at 0.
const BY_HAND = [
  // QA, rolls (defect, refund, claim, claim cost), rows on the result screen, their sum, reputation after
  ['none',   [0.30, 0.5, 0.9, 0], '+100 0 -45', 55, 30],
  ['none',   [0.10, 0.5, 0.9, 0], '+100 -25 0 -45', 30, 0],
  ['basic',  [0.04, 0.999, 0, 0], '+100 -25 -10 -60 -30', -25, 0],
  ['basic',  [0.50, 0, 0, 0], '+100 -25 -10', 65, 10],
  ['strict', [0.50, 0, 0, 0], '+100 -25 -25', 50, 20],
  ['strict', [0.50, 0, 0, 0], '+100 -25 -25', 50, 30],
  ['strict', [0.50, 0, 0, 0], '+100 -25 -25', 50, 40],
  ['strict', [0.50, 0, 0, 0], '+100 -25', 75, 50],
  ['strict', [0.50, 0, 0, 0], '+100 -25', 75, 60],
  ['strict', [0.50, 0, 0, 0], '+100 -25', 75, 70],
];

// Plays that season through the page's buttons and collects every word on every screen. With
// `reopen`, the tab is closed and the saved game resumed before each button.
function playByHand(saves, reopen) {
  let page = openPage(saves), silver = START_SILVER, reputation = START_REP;
  const screens = [], nextLabels = [];
  const arrive = () => {
    if (reopen) {
      page = openPage(saves);
      page.press('resumeGame()');
    }
    screens.push(page.everything());
  };
  page.choose('maximizer');
  begin(page, 'weak', 'guild');
  BY_HAND.forEach(([qa, rolls, rows, profit, after], i) => {
    arrive();
    const history = page.text('sparkline-wrap-round') ? page.element('sparkline-round').nodes.length : 0;
    equal([figures(page, 'round-num', 'stat-silver', 'stat-rep'), page.element('progress-fill').style.width, page.element('qa-primer').open, history],
      [`${i + 1} ${silver} ${reputation}`, i * 10 + '%', i === 0, i], `Round ${i + 1}: status, progress, open QA help, profit history`);
    page.choose(qa);
    send(page, rolls);
    arrive();
    equal(resultScreen(page), { rows, profit: signed(profit), reputation: `${reputation} ${after} ${signed(after - reputation)}` },
      `Round ${i + 1} result`);
    const marked = page.element('sparkline-outcome').nodes.findIndex(bar => bar.classList.contains('current'));
    equal([page.text('outcome-round'), marked], [String(i + 1), i], `Round ${i + 1} is named, and marked in the profit history`);
    nextLabels.push(page.text('btn-next'));
    silver += profit;
    reputation = after;
    page.press('nextRound()');
  });
  equal(nextLabels.map(label => label === nextLabels[0]), BY_HAND.map((_, i) => i < ROUNDS - 1), 'Only the last round\'s button reads differently');
  screens.push(page.everything());
  return { page, screens };
}

const { page: ledger, screens } = playByHand(new Map());
equal([ledger.text('debrief-inst-name'), figures(ledger, 'db-silver', 'db-rep', 'db-defects', 'db-lawsuits')],
  [INST.weak.name, '700 70 3 10 1'], 'Final silver, reputation, defects of 10, and penalties');
ok(ledger.element('db-silver').classList.contains('positive'), 'Ending above the opening 200 shows as a gain');
// The same rolls under each fixed rule. No QA fails rounds 1-3 like the student: 55 + 30 - 15, then
// 4 x 75 and 3 x 100. Basic passes round 1: 90 + 45 + 0, then 4 x 65 and 3 x 90. Strict fails only
// round 3, at reputation 90: 75 + 75 - 15, then 7 x 75. Each adds the opening 200.
equal(whatIfTable(ledger), [
  'best-silver badge-run 3 870 70',
  'ex-ante-optimal badge-ev 2 865 70',
  '1 860 100',
  'your-row 3 700 70',
], 'What-if table: No QA, Basic, Strict, and the student');
// Averaging all 1,024 ways the ten defect rolls can fall, as refExpected does above, gives 909.4
// silver, 209 more than this season. These choices average 2 x 0.40 + 2 x 0.20 + 6 x 0.05 = 1.5
// defects in 10 rounds, and this season had 3.
equal(figures(ledger, 'db-skill-luck'), '909 700 209 1.5 10 3', 'Skill vs. luck');
// (2 x 0 + 2 x 1 + 6 x 2) / 10 = 1.4 on the caution index, from 2 No QA, 2 Basic and 6 Strict.
const revealed = numbers(ledger.text('db-revealed'));
equal([revealed[0], ...revealed.slice(-3)], [1.4, 2, 2, 6], 'Caution index and QA mix');
const TYPE_NAMES = vm.runInContext('PERSONALITY_LABELS', game);
const typesNamed = page => page.text('db-personality').match(new RegExp(Object.values(TYPE_NAMES).join('|'), 'g'));
equal(typesNamed(ledger), [TYPE_NAMES.maximizer, TYPE_NAMES.minimizer], 'A stated maximizer who played as a minimizer');
// Reputation first reached 0 in round 2, and round 3 was the worst.
const [recap] = ledger.element('db-insights').querySelectorAll('.lesson-recap').map(words);
equal(figuresIn(recap), '3 1.5 1 0 2 3 -25', 'Recap: defects, their average, penalties, lowest reputation and worst round');
ok(recap.includes(BUYERS.guild.weak.label), 'Recap names the buyer in the worst round');

// The charts name every value for screen readers. They space the rounds evenly and draw the values
// and the reference lines on one scale, inside the frame. The silver axis runs from 200 to 700 plus a
// tenth of that range at each end: 150 to 750.
const near = (a, b) => Math.abs(a - b) < 1e-6;
for (const [id, values, references, axis] of [
  ['db-chart-silver', [200, 255, 285, 260, 325, 375, 425, 475, 550, 625, 700], [200], '750 150 5 10 700'],
  ['db-chart-rep', [70, 30, 0, 0, 10, 20, 30, 40, 50, 60, 70], [80, 40], '100 0 80 40 5 10 70'],
]) {
  const [svg, ...parts] = inside(ledger.element(id));
  equal(numbers(svg.attributes['aria-label']), values.flatMap((v, i) => (i ? [i, v] : [v])), id + ' label: start, then each round');
  equal(figuresIn(parts.filter(el => el.tag === 'text').map(words).join(' ')), axis, id + ' axis, rounds and last value');
  const points = parts.find(el => el.tag === 'polyline').attributes.points.split(' ').map(p => p.split(',').map(Number));
  const lines = parts.filter(el => el.attributes.class === 'trend-ref').map(el => Number(el.attributes.y1));
  const heights = [...values.map((v, i) => [v, points[i][1]]), ...references.map((v, i) => [v, lines[i]])];
  heights.sort((a, b) => a[0] - b[0]);
  const [[low, bottom], [high, top]] = [heights[0], heights.at(-1)];
  ok(top < bottom && heights.every(([v, y]) => near(y, bottom + (top - bottom) * (v - low) / (high - low))), id + ' scale');
  const [, , width, height] = svg.attributes.viewBox.split(' ').map(Number);
  ok(points.every(([x, y], i) => near(x - points[0][0], i * (points[1][0] - points[0][0])) &&
    x > 0 && x < width && y > 0 && y < height), id + ' spacing');
}
{
  const profits = BY_HAND.map(([, , , profit]) => profit);
  const chart = ledger.element('sparkline-debrief');
  equal(figuresIn(chart.attributes['aria-label']), profits.map((p, i) => `${i + 1} ${signed(p)}`).join(' '), 'Profit bars label');
  // The tallest bar is 75 silver. Heights are whole pixels, so allow one silver either way.
  const heights = chart.nodes.map(bar => parseFloat(bar.style.height));
  ok(chart.nodes.every((bar, i) => bar.classList.contains('negative') === profits[i] < 0 &&
    Math.abs(heights[i] / Math.max(...heights) * 75 - Math.abs(profits[i])) < 1), 'Profit bars are in proportion, with losses marked');
}

// ── Every market, buyer and tier: the order, the result and the explanation agree ──
// The expected figures come from the reference model at the top of this file.
const TIER_NAMES = vm.runInContext('TIER_LABEL', game), CROSSINGS = vm.runInContext('TIER_CHANGE', game);
const ODDS = vm.runInContext('DEFECT_ODDS', game);
for (const market of ['weak', 'strong']) {
  for (const type of TYPES) {
    const page = openPage();
    begin(page, market, type);
    const info = BUYERS[type][market];
    const [least, most] = INST[market].refundRange.map(amount => Math.round(amount * mult(type, market).refund));
    for (const rep of [0, 20, 39, 40, 70, 80, 81, 96, 100]) {
      for (const [what, rolls] of [['clean', [0.5, 0, 0, 0]], ['defect', [0, 0, 0.999, 0]], ['legal', [0, 0.999, 0, 0.999]]]) {
        const label = [market, type, 'at', rep, what].join(' ');
        const o = refOutcome(market, type, 'basic', rep, rolls);
        const cut = revenueOf(market, type, 'high') - o.revenue;
        const odds = Number((100 * chanceOf(market, type, tierOf(rep))).toFixed(3)) + '%';
        const after = clampRep(rep + o.repChange), change = after - rep;
        const [from, to] = [tierOf(rep), tierOf(after)];

        Object.assign(page.state, { reputation: rep, round: 1, history: [] });
        page.tab.renderRoundScreen();
        page.tab.showScreen('screen-round');
        equal([page.text('inst-badge'), page.text('buyer-label').includes(info.label), page.text('buyer-desc'), page.text('flavor-text'),
          page.text('stat-rep-tier'), figures(page, 'buyer-refund', 'buyer-penalty')],
          [INST[market].name, true, info.desc, SAME_ORDER, TIER_NAMES[from], `${least} ${most} ${odds}`], label + ': order');

        send(page, rolls);
        equal({
          ...resultScreen(page),
          banner: page.element('outcome-banner').classList.contains('outcome-bad'),
          buyer: [page.text('outcome-buyer-label').includes(info.label), page.text('outcome-sub')],
          penalty: [page.text('ld-lawsuit-label'), page.text('lawsuit-title'), figures(page, 'lawsuit-desc')],
          tier: [page.text('rep-tier-after'), page.element('rep-bar').style.width],
          gains: ['ld-total', 'rep-delta'].map(id => page.element(id).classList.contains('positive')),
        }, {
          rows: [signed(o.revenue + cut), ...(cut ? [-cut] : []), -QA.basic.cost,
            ...(o.isDefective ? [-o.refund] : []), ...(o.lawsuitFiled ? [-o.lawsuitCost] : [])].join(' '),
          profit: signed(o.profit),
          reputation: `${rep} ${after} ${signed(change)}`,
          banner: o.isDefective,
          buyer: [true, info.react[what]],
          penalty: o.lawsuitFiled ? [info.legalLabel, info.legalAlert, String(o.lawsuitCost)] : ['', '', ''],
          tier: [TIER_NAMES[to], after + '%'],
          gains: [o.profit >= 0, !o.isDefective],
        }, label + ': result');

        // "Why this happened": one line for each fact, in this order, giving its figure.
        const facts = [[ODDS.basic]];
        if (o.isDefective) facts.push([o.refund], o.lawsuitFiled ? [odds, o.lawsuitCost] : [odds]);
        if (cut) facts.push([cut]);
        facts.push(change ? [Math.abs(change)] : [0, 100].includes(after) ? [after] : []);
        if (from !== to) facts.push([CROSSINGS[from + '>' + to]]);
        const lines = page.element('outcome-why').nodes.map(words);
        const gives = (line, fact) => (typeof fact === 'number' ? figuresIn(line).split(' ').includes(String(fact)) : line.includes(fact));
        ok(lines.length === facts.length && lines.every((line, i) => facts[i].every(fact => gives(line, fact))),
          `${label}: explanation should give ${JSON.stringify(facts)} but says ${JSON.stringify(lines)}`);
      }
    }
  }
}

// ── Saved games ──
// Clean shipments, one after another. The QA choice stays selected from round to round.
function trade(page, rounds) {
  for (let i = 0; i < rounds; i++) {
    send(page, [0.5, 0, 0, 0]);
    page.press('nextRound()');
  }
}
// What the start page offers: the progress of a game to resume, and results to view in each market.
const offered = page => [figures(page, 'resume-desc'), ...['btn-ledger-weak', 'btn-ledger-strong'].map(id => shown(page.element(id)))];
{
  const [bazaar, corporate] = ["viewSavedLedger('weak')", "viewSavedLedger('strong')"];
  const saves = new Map();
  equal(playByHand(saves, true).screens, screens, 'Closing the tab before every button changes nothing a student reads');
  const blocked = { get() { throw new Error('Access is denied'); }, set() { throw new Error('Access is denied'); } };
  equal(playByHand(blocked).screens, screens, 'With storage blocked the game still runs to the end');
  equal(openPage().text('saved-runs'), '', 'A first visit offers no saved games');
  equal(openPage(new Map([['ea-nasir-save-v1', '{broken']])).text('saved-runs'), '', 'An unreadable save is ignored');

  let page = openPage(saves);
  equal(offered(page), ['', true, false], 'A finished game leaves its results and nothing to resume');
  page.press(bazaar);
  equal(page.everything(), screens.at(-1), 'Saved results read as they did when the game ended');
  page.press('resetGame()');

  // A corporate season with Basic QA, by a stated Reputation Builder. Each clean Government order earns 120 - 10.
  page.choose('builder');
  begin(page, 'strong', 'palace');
  equal(offered(openPage(saves)), ['0 10', true, false], 'A game is saved as it starts, with 0 of 10 rounds played');
  trade(page, ROUNDS);
  page.press('resetGame()');
  equal(offered(page), ['', true, true], 'Each market keeps its last results');
  equal(['institution-selector', 'personality-selector'].map(id =>
    page.element(id).querySelectorAll('.option-card.selected').map(card => card.dataset.value)),
    [['weak'], []], 'Play Again goes back to the Bazaar, with no philosophy chosen');

  // A second Bazaar season, with No QA. Two rounds in, look at the corporate results, then return.
  begin(page, 'weak', 'guild');
  equal(page.text('sparkline-wrap-round'), '', 'A new game starts without the last one\'s profits');
  page.choose('none');
  trade(page, 2);
  page = openPage(saves);
  equal([offered(page), page.text('resume-desc').includes(INST.weak.name)], [['2 10', true, true], true], 'A Bazaar game in progress is offered');
  page.press(corporate);
  equal([page.text('debrief-inst-name'), figures(page, 'db-silver')], [INST.strong.name, String(START_SILVER + 10 * 110)], 'Corporate results');
  equal(typesNamed(page), [TYPE_NAMES.builder], 'Basic QA every round fits a stated Reputation Builder');
  const library = vm.runInContext('LESSON_LIBRARY', page.tab);
  const [first, second] = page.tab.lessonCandidates(page.tab.classifyRevealedStrategy()).map(key => library[key].title);
  const titles = page.element('db-insights').querySelectorAll('.lesson-title').map(words);
  ok(titles.length === 2 && titles[0] === first && titles[1].includes(second), 'The two best-fitting lessons, in order');
  page.press('resetGame()');
  page.press('resumeGame()');
  equal(figures(page, 'round-num', 'stat-silver'), `3 ${START_SILVER + 2 * 100}`, 'Looking at old results leaves the game in progress alone');
  trade(page, ROUNDS - 2);

  // Ten clean sales at 100 each, less 0, 10 or 25 for QA. The student's own row ties with "Skip QA every round".
  equal(whatIfTable(page), [
    'best-silver badge-run 0 1200 100',
    'ex-ante-optimal badge-ev 0 1100 100',
    '0 950 100',
    'your-row best-silver badge-run 0 1200 100',
  ], 'Rows that tie for the most silver are both best');
  equal(page.text('db-personality-section'), '', 'No stated type, no comparison with it');
  const newest = page.everything();
  page.press('resetGame()');
  equal(offered(page), ['', true, true], 'A finished game is no longer offered for resuming');
  page.press(bazaar);
  equal(page.everything(), newest, 'The newest Bazaar results replace the old ones');
}

// ── Copy Summary, and volatility at its cutoffs ──
{
  const usual = ledger.text('btn-copy-summary'), replies = [];
  for (const allowed of [true, false]) {
    const copied = [], timers = [];
    // This clipboard answers at once instead of returning a promise.
    const writeText = text => ({ then: (done, refused) => (allowed ? done(copied.push(text)) : refused()) });
    ledger.tab.navigator = { clipboard: { writeText } };
    ledger.tab.setTimeout = run => timers.push(run);
    ledger.press('copySummary()');
    equal(copied, allowed ? [ledger.tab.buildSummaryText()] : [], 'Copy Summary copies the summary checked above, if the browser allows it');
    replies.push(ledger.text('btn-copy-summary'));
    timers.forEach(run => run());
    equal(ledger.text('btn-copy-summary'), usual, 'The button goes back to its usual label');
  }
  equal(new Set([usual, ...replies]).size, 3, 'The button says whether copying worked');

  // The season above: profits average 50. Their squared gaps from it, 25 + 400 + 5625 + 225 + 3 x 625,
  // average 815, and the square root of 815 is 28.5.
  const volatility = () => inside(ledger.element('db-volatility')).filter(el => el.tag === 'strong').map(el => words(el).split(' ')[0]);
  equal(volatility(), ['-25', '75', '29', 'moderate'], 'Volatility of the season worked by hand');
  // Profits that alternate between two amounts have a standard deviation of half their difference.
  for (const [high, low, level] of [[100, 71, 'low'], [100, 70, 'moderate'], [100, 31, 'moderate'], [100, 30, 'high']]) {
    ledger.state.history.forEach((round, i) => { round.roundProfit = i % 2 ? high : low; });
    ledger.tab.renderDebriefScreen();
    equal(volatility(), [low, high, Math.round((high - low) / 2), level].map(String), `Volatility of ${low} and ${high} in turn`);
  }
}

// ── Figures quoted on the page and in the lessons ──
// If one of these fails after a change to the constants, the sentence needs the new figure.
{
  const page = openPage();
  const percent = qa => Math.round(QA[qa].defectProb * 100);
  const extra = QA.strict.cost - QA.basic.cost, avoided = QA.basic.defectProb - QA.strict.defectProb;
  const quotesOnly = (text, allowed, message) => equal(numbers(text).filter(n => !allowed.includes(n)), [], message + ' quotes no other figure');
  for (const card of page.element('qa-selector').querySelectorAll('.option-card')) {
    const qa = card.dataset.value, figure = [QA[qa].cost, percent(qa)];
    equal([numbers(card.textContent), numbers(card.attributes['aria-label'])], [figure, figure],
      qa + ' card shows the cost and defect chance, on screen and to screen readers');
  }
  const help = inside(page.element('qa-primer')).filter(el => el.tag === 'li');
  Object.keys(QA).forEach((qa, i) => {
    const [bad, outOf] = numbers(ODDS[qa]);
    equal(bad / outOf, QA[qa].defectProb, `${qa}: "${ODDS[qa]}" is the defect rate`);
    // Strict also quotes its extra cost over Basic, and how many rounds it takes to prevent a defect.
    quotesOnly(help[i].textContent, [bad, outOf, QA[qa].cost, ...(qa === 'strict' ? [extra, Math.round(1 / avoided)] : [])], qa + ' help');
  });
  const lessons = vm.runInContext('LESSON_LIBRARY', game), examples = vm.runInContext('LESSON_EXAMPLES', game);
  const suits = TYPES.flatMap(type => INST.strong.lawsuitCostRange.map(cost => Math.round(cost * mult(type, 'strong').lawsuitCost)));
  quotesOnly(lessons.wrongRegime.body, [percent('none'), percent('basic'), percent('strict'), QA.basic.cost, extra], 'Basic QA lesson');
  quotesOnly(lessons.overInsurance.body, [extra, Math.round(extra / avoided)], 'Over-insurance lesson');
  quotesOnly(lessons.luckyBinary.body, [Math.min(...suits), Math.max(...suits)], 'Missed-lawsuit lesson');
  const { cls } = season('weak', [...same10('basic', 'guild').slice(3), ...same10('strict', 'guild').slice(7)], 'minimizer');
  const stated = game.fillLesson('statedVsRevealed', cls);
  ok(stated.includes(TYPE_NAMES.minimizer) && stated.includes(TYPE_NAMES.builder), 'A minimizer who mostly chose Basic QA is told of both types');
  for (const key of Object.keys(lessons)) {
    ok(examples[key] && !/[{}]|undefined/.test(game.fillLesson(key, cls)), key + ' lesson fills its blanks and has a real-world example');
  }
}

for (const note of inert) console.log('Note: ' + note);
console.log(checks + ' model checks passed');
