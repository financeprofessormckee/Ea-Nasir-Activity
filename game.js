/* ============================================================
   Cuneiform Capitalism: A Game of Risk and Reward — Game Logic
   ============================================================ */

// ── Configuration ────────────────────────────────────────────

/*
  Reputation and formal institutions are SUBSTITUTES for contract enforcement.

  Weak institutions (Ancient Bazaar):
    - Reputation spreads fast (2x multiplier) and does most of the enforcing.
    - Each defect can dramatically erode your standing.
    - Fines and claims are possible; reputational collapse is the main risk.

  Strong institutions (Modern Corporate):
    - Reputation moves slowly (0.5x). Courts enforce contracts regardless of rep.
    - Rep erosion is mild; formal legal consequences are severe.
*/

const INSTITUTIONS = {
  weak: {
    name: "Ancient Bazaar",
    refundRange:      [30, 60],
    lawsuitCostRange: [30, 70],
    lawsuitProb:      { high: 0.005, medium: 0.015, low: 0.03 },
    repSpeedMult:     2.0,
    repDropBase:      16,
    repGainBase:      4,
    complaintMult:    { high: 0.8, medium: 1.0, low: 1.6 },
    revenueBase:      100,
    revenueLowRep:    75,
  },
  strong: {
    name: "Modern Corporate",
    refundRange:      [40, 80],
    lawsuitCostRange: [150, 250],
    // Raised from 0.02/0.10/0.20 (issue #5). A Basic-QA season draws at least
    // one lawsuit 25% of the time (was 18%). balance_sim.py, 50,000 games,
    // 2026-12-12 with buyer types: Basic 977, Strict 940, None 919.
    lawsuitProb:      { high: 0.03, medium: 0.15, low: 0.30 },
    repSpeedMult:     0.5,
    repDropBase:      8,
    repGainBase:      3,
    complaintMult:    { high: 0.9, medium: 1.0, low: 1.2 },
    revenueBase:      100,
    revenueLowRep:    90,
  }
};

const QA_OPTIONS = {
  none:   { label: "No QA",     cost: 0,  defectProb: 0.40 },
  basic:  { label: "Basic QA",  cost: 10, defectProb: 0.20 },
  strict: { label: "Strict QA", cost: 25, defectProb: 0.05 },
};

/*
  Buyer types. Who you ship to changes what a defect costs:
    - Palace:  pays a premium. In the bazaar a defect can draw a royal fine.
    - Temple:  pays a little more and never forgets. Defects hit reputation hard.
    - Guild:   the ordinary merchant network. Word spreads both ways.
    - Foreign: a one-off buyer who sails away. Cheating one really does pay,
               which is the honest half of the repeated-game lesson.
  Multipliers scale the institution's own parameters, so the Bazaar/Corporate
  contrast is preserved. `portrait` names the art slot (see ART_BIBLE.md).
*/
const BUYER_TYPES = {
  palace: {
    weak: {
      label: "Palace", icon: "👑", portrait: "the king's steward",
      desc: "Pays a premium. The palace can impose an additional fine.",
      legalLabel: "Palace fine", legalAlert: "Royal Fine Levied!",
      react: { clean: "The steward records a clean delivery for the palace.",
               defect: "The steward notes the flaw in the palace ledger.",
               legal: "The steward reports you to the palace. A royal fine is levied." },
    },
    strong: {
      label: "Government", icon: "🏛️", portrait: "a government procurement officer",
      desc: "Pays a premium. Contract penalties and audits are aggressive.",
      legalLabel: "Contract penalty", legalAlert: "Contract Penalty Assessed!",
      react: { clean: "The contracting officer signs off on the delivery.",
               defect: "The contracting officer files a quality deficiency report.",
               legal: "The agency invokes the penalty clause and refers it to counsel." },
    },
    mult: {
      weak:   { revenue: 1.25, refund: 1.0, repDrop: 1.0,  repGain: 1.0,  lawsuitProb: 8.0, lawsuitCost: 2.0 },
      strong: { revenue: 1.2,  refund: 1.0, repDrop: 1.0,  repGain: 1.0,  lawsuitProb: 1.5, lawsuitCost: 1.2 },
    },
  },
  temple: {
    weak: {
      label: "Temple", icon: "🌙", portrait: "a priest of Nanna",
      desc: "Pays a little more. Priests keep records and long memories.",
      legalLabel: "Claim settlement", legalAlert: "Claim filed",
      react: { clean: "The priest tallies the ingots and nods.",
               defect: "The priest writes your name on a tablet that will outlast you.",
               legal: "The temple takes its grievance before the judges." },
    },
    strong: {
      label: "Regulated", icon: "📋", portrait: "a compliance lead at a regulated buyer",
      desc: "Pays a little more. Every lot is traceable; defects stay on file.",
      legalLabel: "Lawsuit settlement", legalAlert: "Lawsuit Filed!",
      react: { clean: "Compliance logs the lot as conforming.",
               defect: "Compliance opens a corrective-action file with your name on it.",
               legal: "Compliance escalates to legal. They are seeking damages." },
    },
    mult: {
      weak:   { revenue: 1.1, refund: 1.0, repDrop: 1.6, repGain: 1.0, lawsuitProb: 1.0, lawsuitCost: 1.0 },
      strong: { revenue: 1.1, refund: 1.0, repDrop: 1.6, repGain: 1.0, lawsuitProb: 1.3, lawsuitCost: 1.0 },
    },
  },
  guild: {
    weak: {
      label: "Merchant", icon: "🤝", portrait: "Nanni, a merchant of Ur",
      desc: "An ordinary trader. Merchants talk, for better or worse.",
      legalLabel: "Claim settlement", legalAlert: "Claim filed",
      react: { clean: "The merchant will mention you kindly in the market.",
               defect: "The merchant is already telling the others.",
               legal: "The merchant has had enough and takes you before the judges." },
    },
    strong: {
      label: "Networked", icon: "🤝", portrait: "a distributor's buyer",
      desc: "A typical account. Buyers compare notes across the industry.",
      legalLabel: "Lawsuit settlement", legalAlert: "Lawsuit Filed!",
      react: { clean: "The buyer adds you to their preferred-vendor notes.",
               defect: "The buyer is already comparing notes with their peers.",
               legal: "The buyer's legal team is filing suit." },
    },
    mult: {
      weak:   { revenue: 1.0, refund: 1.0, repDrop: 1.25, repGain: 1.25, lawsuitProb: 1.0, lawsuitCost: 1.0 },
      // 1.7, not 1.25: the corporate base gain is 1.5, and 1.25x would
      // round back to the same 2 points, so this buyer would gain no faster.
      strong: { revenue: 1.0, refund: 1.0, repDrop: 1.25, repGain: 1.7,  lawsuitProb: 1.0, lawsuitCost: 1.0 },
    },
  },
  foreign: {
    weak: {
      label: "Foreign", icon: "⛵", portrait: "a Dilmun sea trader",
      desc: "Pays less and sails away. Few at home will hear how it went.",
      legalLabel: "Claim settlement", legalAlert: "Claim filed",
      react: { clean: "The trader loads the ingots and sails with the tide.",
               defect: "The trader grumbles, takes a partial refund, and sails away.",
               legal: "Surprisingly, the trader stays to press a claim before the judges." },
    },
    strong: {
      label: "One-off", icon: "📦", portrait: "a one-off spot buyer",
      desc: "Pays less and will not reorder. Few will hear how it went.",
      legalLabel: "Lawsuit settlement", legalAlert: "Lawsuit Filed!",
      react: { clean: "The spot buyer pays the invoice and moves on.",
               defect: "The spot buyer takes a partial refund and moves on.",
               legal: "Unusually, the spot buyer files a claim." },
    },
    mult: {
      weak:   { revenue: 0.9, refund: 0.4, repDrop: 0.25, repGain: 0.25, lawsuitProb: 0.25, lawsuitCost: 1.0 },
      strong: { revenue: 0.9, refund: 0.4, repDrop: 0.25, repGain: 0.25, lawsuitProb: 0.5,  lawsuitCost: 1.0 },
    },
  },
};

// Portrait art is generated separately (ART_BIBLE.md). Flip a market to true
// once its files exist at assets/portraits/{market}_{type}_{expression}.webp;
// until then the buyer card shows a lettered placeholder tile.
const PORTRAITS_READY = { weak: true, strong: true };

const TOTAL_ROUNDS   = 10;
const STARTING_SILVER = 200;
const STARTING_REP    = 70;

const FLAVOR_TEXTS = {
  weak: {
    general: [
      { type: 'temple',  text: "A temple contractor in the city of Nippur requires copper ingots for sacred vessels. The priests have high standards and long memories." },
      { type: 'guild',   text: "A wealthy merchant guild needs copper sheets for trade caravans heading south to the Gulf ports." },
      { type: 'palace',  text: "The palace administrator has placed an urgent order. They need copper fittings for the city gates, and they need them now." },
      { type: 'guild',   text: "A shipbuilder in the harbor district requires copper for new vessel fittings. He inspects every piece himself." },
      { type: 'guild',   text: "A bronze-smith of some renown has commissioned a large batch of ingots. He is known for turning away inferior work." },
      { type: 'guild',   text: "A group of traveling merchants offers a substantial contract. They have heard of you and are watching carefully." },
      { type: 'temple',  text: "A prominent temple is expanding and needs copper for statuary. The head priest is exacting and well-connected." },
      { type: 'guild',   text: "A new buyer approaches, referred by a past client. Your reputation has reached them before you have." },
      { type: 'palace',  text: "The city's chief administrator has commissioned copper writing instruments for the royal archive. The palace will judge its suppliers by how well they hold up." },
      { type: 'guild',   text: "A caravan master bound for Mari needs ingots to trade upriver. He returns this way every season and talks freely with other merchants on the road." },
      { type: 'palace',  text: "An Elamite envoy is procuring copper on behalf of his prince. Diplomatic gifts require pieces fit to be unwrapped before a foreign court." },
      { type: 'palace',  text: "A weapons-smith outfitting the city garrison needs ingots by the dozen. The captain of the guard inspects the finished blades himself." },
      { type: 'guild',   text: "A jeweler from the goldsmiths' quarter wants soft copper for fine inlay. Her clients are the wives of the city's wealthiest men." },
      { type: 'guild',   text: "A widow running her late husband's foundry places her first order under her own name. The other smiths are watching to see whom she'll favor." },
      { type: 'temple',  text: "A scribe-school administrator needs copper styluses for a new class of pupils. The school takes its supplies, and its complaints, straight to the palace." },
      { type: 'foreign', text: "A river-trader from Ur has come upstream with silver to spend. He buys in bulk, sells in distant ports, and answers to no one you know." },
      { type: 'guild',   text: "A coppersmith's guild representative wants ingots to distribute among the guild's apprentices. The guild's elders set prices city-wide." },
      { type: 'guild',   text: "A landowner is building an irrigation works and needs copper fittings for the sluice gates. The works will bear his name for generations." },
      { type: 'foreign', text: "A foreign caravan from Dilmun arrives unannounced, asking to buy what's on hand. They came a long way and may never come again." },
      { type: 'foreign', text: "A Meluhhan trader, far from the Indus, wants ingots for the voyage home. His ship sails with the next tide, and no one in the harbor knows his house." },
      { type: 'temple',  text: "A priest of Inanna commissions ingots for a votive offering. The piece will be displayed in the temple precinct where every visiting merchant will see it." },
      { type: 'guild',   text: "An aging master-smith is filling his last commission before retiring. His apprentices, who will be your future buyers, are doing most of the inspecting." },
      { type: 'palace',  text: "A tax-farmer for the palace needs copper to settle accounts with a vassal town. Whatever you sell him will pass through many hands before it rests." },
    ],
    finale: [
      { type: 'guild',   text: "A grand merchant house places their final order of the season. They will remember how this partnership ends." },
      { type: 'temple',  text: "The harvest festival approaches, and a temple steward places the last great commission before the city turns to celebration. The accounting will be settled after the festival concludes." },
      { type: 'guild',   text: "A caravan is loading for the long winter route south, the last to leave before the rains. Whatever ingots go with it will be talked about all season at the far end." },
    ],
  },
  strong: {
    general: [
      { type: 'temple',  text: "A regional hospital system's procurement office needs a bulk order of your product. Their compliance team is strict and their institutional memory is long." },
      { type: 'guild',   text: "A national distributor wants units to resell into their regional retail channel. Their reorder volume depends on how this first shipment lands." },
      { type: 'palace',  text: "A government agency has placed a rush order with hard deadline penalties written into the contract. Late delivery is not an option." },
      { type: 'guild',   text: "A manufacturing client requires components for their production line. Their in-house QA team audits every shipment that comes through the dock." },
      { type: 'guild',   text: "A boutique premium brand has commissioned a large batch. They are publicly known for dropping suppliers whose output falls below spec." },
      { type: 'guild',   text: "An industry-analyst firm is running a vendor pilot with your company. They are watching the relationship carefully and writing it up." },
      { type: 'guild',   text: "A major university procurement office is expanding facilities and needs a large order. The head of procurement is exacting and well-connected in the industry." },
      { type: 'guild',   text: "An inbound lead arrives, referred by a past client. Your reputation has reached them before your sales team has." },
      { type: 'guild',   text: "A high-profile customer has commissioned a flagship product that will carry their logo. Their own customers will see whatever you ship." },
      { type: 'temple',  text: "An aerospace tier-1 supplier needs parts for a subassembly going onto a commercial airframe. Every lot is traceable, and every defect gets a report." },
      { type: 'guild',   text: "A discount big-box retailer wants a private-label run at thin margins and high volume. They drop suppliers quickly and talk to every other retailer about who they dropped and why." },
      { type: 'palace',  text: "A defense contractor places an order under a federal program. The audit trail will outlive everyone currently working on it." },
      { type: 'guild',   text: "An EV battery startup needs components for their pre-production line. They're loud on industry podcasts about which suppliers they love and which they don't." },
      { type: 'guild',   text: "A regional grocery chain wants units for in-store fixtures. Their facilities team swaps notes monthly with their counterparts at three competing chains." },
      { type: 'temple',  text: "A pharmaceutical packager needs components meeting FDA traceability requirements. One bad lot can force a recall and bring FDA inspectors to their plant." },
      { type: 'guild',   text: "A trade-show organizer is sourcing units for a flagship industry expo. Whatever you ship will be inspected by every competitor walking the floor." },
      { type: 'guild',   text: "A consumer-electronics brand on Amazon needs a fast pre-holiday run. Their product page reviews will mention build quality within two weeks of shipping." },
      { type: 'guild',   text: "A union purchasing co-op places an order on behalf of forty member shops. Their newsletter goes out every quarter and names names." },
      { type: 'palace',  text: "A green-energy installer wants components for a flagship municipal solar project. The ribbon-cutting will have the mayor and the local press in attendance." },
      { type: 'guild',   text: "A streaming-platform set designer needs units as on-camera props for a hit production. Whatever ships will be visible to millions of viewers." },
      { type: 'guild',   text: "A private-equity-owned roll-up of regional service shops places a centralized purchase. Procurement was just consolidated, and one contract now decides who supplies all 18 locations." },
      { type: 'guild',   text: "A B-corp specialty retailer wants units for their flagship store. Their customers post unboxing videos, and their buyers screenshot defects to their group chat." },
      { type: 'foreign', text: "An overseas importer places a single spot order through a freight broker. They have never bought from you before, and you doubt they plan to do so again." },
      { type: 'foreign', text: "A liquidation buyer wants whatever you can ship this week for a one-time clearance event. Because the sale is a one-time clearance, they are unlikely to reorder, give references, or follow up." },
    ],
    finale: [
      { type: 'guild',   text: "A major enterprise account places their end-of-fiscal-year renewal. They will remember how this partnership closes out the year." },
      { type: 'guild',   text: "Q4 closes next week and a strategic account is placing the order that will define your category review going into the new fiscal year. Their procurement team writes the supplier scorecard after the holidays." },
      { type: 'guild',   text: "A long-standing customer is consolidating vendors heading into next year's budget cycle. This shipment is the last data point before they decide who stays on the approved list." },
    ],
  },
};

const PERSONALITY_LABELS = {
  maximizer: "Short-Term Maximizer",
  builder:   "Reputation Builder",
  minimizer: "Risk Minimizer",
};

// ── Analytics ─────────────────────────────────────────────────

// Fire an anonymous, aggregate GoatCounter event. Never throws — analytics must
// not break the game, and it silently no-ops if the script is blocked/absent.
function trackEvent(path, title) {
  try {
    if (window.goatcounter && typeof window.goatcounter.count === 'function') {
      window.goatcounter.count({ path, title, event: true });
    }
  } catch (e) {
    /* analytics must never break the game */
  }
}

// ── State ─────────────────────────────────────────────────────

let state = {};

// ── Utilities ─────────────────────────────────────────────────

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// Map a uniform [0,1) roll onto an inclusive integer range using the same
// scheme as randInt. Lets us pre-draw every roll the world hands the seller,
// store it on the round record, and replay any counterfactual deterministically.
function mapRoll(roll, [lo, hi]) {
  return Math.floor(roll * (hi - lo + 1)) + lo;
}

function getRepTier(rep) {
  if (rep > 80) return 'high';
  if (rep >= 40) return 'medium';
  return 'low';
}

const TIER_LABEL  = { high: 'High', medium: 'Medium', low: 'Low' };
const DEFECT_ODDS = { none: '2 in 5', basic: '1 in 5', strict: '1 in 20' };

function setTierTag(id, rep) {
  const el = document.getElementById(id);
  if (!el) return;
  const tier = getRepTier(rep);
  el.textContent = TIER_LABEL[tier];
  el.className   = 'tier-tag tier-' + tier;
}

function formatPct(p) {
  return Number((p * 100).toFixed(3)) + '%';
}

// ── Saved games ───────────────────────────────────────────────
// One in-progress game plus the last finished game in each market, so a
// reload, a closed tab or a switch to the other market loses nothing.

const SAVE_KEY = 'ea-nasir-save-v1';

function loadSave() {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; }
  catch (e) { return {}; }
}

function writeSave(save) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); }
  catch (e) { /* storage blocked: the game still works, it just won't resume */ }
}

function saveProgress(screen) {
  const save = loadSave();
  save.current = { state, screen };
  writeSave(save);
}

function saveFinished() {
  const save = loadSave();
  save.current  = null;
  save.finished = save.finished || {};
  save.finished[state.institutions] = state;
  writeSave(save);
}

function renderSavedRuns() {
  const save     = loadSave();
  const cur      = save.current;
  const finished = save.finished || {};
  const section  = document.getElementById('saved-runs');
  if (!section) return;

  const resumeLine = document.getElementById('resume-line');
  if (cur && cur.state && cur.state.history) {
    const s = cur.state;
    setText('resume-desc', 'Game in progress: ' + INSTITUTIONS[s.institutions].name +
      ', ' + s.history.length + ' of ' + TOTAL_ROUNDS + ' rounds played.');
    resumeLine.classList.remove('hidden');
  } else {
    resumeLine.classList.add('hidden');
  }

  let anyFinished = false;
  for (const inst of ['weak', 'strong']) {
    const btn = document.getElementById('btn-ledger-' + inst);
    const has = !!finished[inst];
    btn.classList.toggle('hidden', !has);
    anyFinished = anyFinished || has;
  }
  document.getElementById('ledgers-line').classList.toggle('hidden', !anyFinished);
  section.classList.toggle('hidden', !(cur || anyFinished));
}

function resumeGame() {
  const cur = loadSave().current;
  if (!cur || !cur.state) return;
  state = cur.state;
  trackEvent('resume', 'Resumed a saved game');
  if (cur.screen === 'screen-outcome' && state.history.length > 0) {
    renderOutcomeScreen(state.history[state.history.length - 1]);
    showScreen('screen-outcome');
  } else {
    renderRoundScreen();
    showScreen('screen-round');
  }
}

function viewSavedLedger(inst) {
  const saved = (loadSave().finished || {})[inst];
  if (!saved) return;
  state = saved;
  trackEvent('view-ledger-' + inst, 'Viewed a saved final ledger');
  renderDebriefScreen();
  showScreen('screen-debrief');
}

document.addEventListener('DOMContentLoaded', renderSavedRuns);

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function shuffled(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Every game meets at least one Palace and one Foreign buyer, so the two
// extremes of counterparty risk both show up in ten rounds.
function drawCustomerOrder(variant) {
  const pool = shuffled(FLAVOR_TEXTS[variant].general);
  const picks = ['palace', 'foreign'].map(t => pool.find(o => o.type === t));
  const rest = pool.filter(o => !picks.includes(o)).slice(0, TOTAL_ROUNDS - 1 - picks.length);
  const finales = FLAVOR_TEXTS[variant].finale;
  const finale = finales[Math.floor(Math.random() * finales.length)];
  return shuffled(picks.concat(rest)).concat([finale]);
}

function currentBuyer() {
  return state.customerOrder[state.round - 1];
}

function buyerInfo(type, variant = state.institutions) {
  return BUYER_TYPES[type][variant];
}

function buyerMult(type, variant = state.institutions) {
  return BUYER_TYPES[type].mult[variant];
}

function revenueFor(cfg, m, tier) {
  return Math.round((tier === 'low' ? cfg.revenueLowRep : cfg.revenueBase) * m.revenue);
}

function getExpectedRevenue() {
  const cfg = INSTITUTIONS[state.institutions];
  return revenueFor(cfg, buyerMult(currentBuyer().type), getRepTier(state.reputation));
}

function penaltyChance(cfg, m, tier) {
  return Math.min(1, cfg.lawsuitProb[tier] * m.lawsuitProb);
}

function scaledCharge(amount, multiplier) {
  return Math.round(amount * multiplier);
}

function reputationChange(cfg, m, tier, isDefective) {
  if (isDefective) {
    return -Math.round(cfg.repDropBase * cfg.repSpeedMult * cfg.complaintMult[tier] * m.repDrop);
  }
  return Math.round(cfg.repGainBase * cfg.repSpeedMult * m.repGain);
}

/*
  One round's consequences, given the world's pre-drawn rolls. Shared by the
  live round and the counterfactual replay so the two can never drift apart.
*/
function computeOutcome(cfg, m, qa, rep, rolls) {
  const tier           = getRepTier(rep);
  const revenue        = revenueFor(cfg, m, tier);
  const revenuePenalty = revenueFor(cfg, m, 'high') - revenue;
  const isDefective    = rolls.defectRoll < qa.defectProb;

  let refund = 0, lawsuitCost = 0, lawsuitFiled = false;

  if (isDefective) {
    refund = scaledCharge(mapRoll(rolls.refundRoll, cfg.refundRange), m.refund);
    if (rolls.lawsuitOccursRoll < penaltyChance(cfg, m, tier)) {
      lawsuitFiled = true;
      lawsuitCost = scaledCharge(mapRoll(rolls.lawsuitCostRoll, cfg.lawsuitCostRange), m.lawsuitCost);
    }
  }

  const repChange = reputationChange(cfg, m, tier, isDefective);
  return { revenue, revenuePenalty, isDefective, refund, lawsuitCost, lawsuitFiled, repChange,
           roundProfit: revenue - qa.cost - refund - lawsuitCost };
}

// ── Game flow ──────────────────────────────────────────────────

function startGame() {
  const instEl = document.querySelector('#institution-selector .option-card.selected');
  const persEl = document.querySelector('#personality-selector .option-card.selected');

  state = {
    silver:              STARTING_SILVER,
    reputation:          STARTING_REP,
    round:               1,
    lawsuits:            0,
    defectiveShipments:  0,
    history:             [],
    institutions:        instEl ? instEl.dataset.value : 'weak',
    personalityType:     persEl ? persEl.dataset.value : null,
    selectedQA:          'basic',
  };
  state.customerOrder = drawCustomerOrder(state.institutions);

  trackEvent('start-' + state.institutions,
    'Game started (' + INSTITUTIONS[state.institutions].name + ')');

  saveProgress('screen-round');
  renderRoundScreen();
  showScreen('screen-round');
}

function sendShipment() {
  const selected = document.querySelector('#qa-selector .option-card.selected');
  const qaKey = selected ? selected.dataset.value : 'basic';
  state.selectedQA = qaKey;

  const record = resolveRound(qaKey);
  saveProgress('screen-outcome');
  renderOutcomeScreen(record);
  showScreen('screen-outcome');
}

function nextRound() {
  if (state.round >= TOTAL_ROUNDS) {
    trackEvent('complete', 'Reached final ledger');
    saveFinished();
    renderDebriefScreen();
    showScreen('screen-debrief');
  } else {
    state.round++;
    saveProgress('screen-round');
    renderRoundScreen();
    showScreen('screen-round');
  }
}

function resetGame() {
  // Clear personality selection (it's optional, so reset to none)
  document.querySelectorAll('#personality-selector .option-card')
    .forEach(c => c.classList.remove('selected'));
  // Reset institution to default
  selectOption('institution-selector', 'weak');
  trackEvent('play-again', 'Restarted the game');
  renderSavedRuns();
  showScreen('screen-setup');
}

// ── Round resolution ───────────────────────────────────────────

function resolveRound(qaKey) {
  const cfg = INSTITUTIONS[state.institutions];
  const qa  = QA_OPTIONS[qaKey];
  const buyerType = currentBuyer().type;

  // Pre-draw every roll the world hands the seller this round so any
  // counterfactual ("what if I'd picked a different QA?") replays the
  // same supply shocks deterministically. Some rolls go unused on rounds
  // without a defect, but they're still "draws of the world."
  const defectRoll        = Math.random();
  const refundRoll        = Math.random();
  const lawsuitOccursRoll = Math.random();
  const lawsuitCostRoll   = Math.random();

  const { revenue, revenuePenalty, isDefective, refund, lawsuitCost, lawsuitFiled,
          repChange, roundProfit } =
    computeOutcome(cfg, buyerMult(buyerType), qa, state.reputation,
                   { defectRoll, refundRoll, lawsuitOccursRoll, lawsuitCostRoll });

  if (isDefective) state.defectiveShipments++;
  if (lawsuitFiled) state.lawsuits++;

  // Save before updating state
  const repBefore    = state.reputation;
  const silverBefore = state.silver;

  state.silver     += roundProfit;
  state.reputation  = clamp(state.reputation + repChange, 0, 100);

  const record = {
    round:          state.round,
    qaKey,
    buyerType,
    defectRoll,        // stored for counterfactual replay
    refundRoll,        // realized refund-amount draw (used if defective)
    lawsuitOccursRoll, // realized lawsuit-trigger draw (used if defective)
    lawsuitCostRoll,   // realized lawsuit-cost draw (used if lawsuit fires)
    isDefective,
    revenue,
    revenuePenalty,
    qaCost:         qa.cost,
    refund,
    lawsuitCost,
    lawsuitFiled,
    repChange,
    repBefore,
    repAfter:       state.reputation,
    silverBefore,
    silverAfter:    state.silver,
    roundProfit,
  };

  state.history.push(record);
  return record;
}

// ── Counterfactual replay ──────────────────────────────────────

/*
  Replays the game using the same realized supply shocks (defect / refund /
  lawsuit rolls) the student actually faced, varying only the QA decision.
  Every row in the strategy-comparison table is a literal "what would have
  happened in this exact world" — not an expected value.
*/
function replayWithFixedQA(qaKey) {
  const cfg = INSTITUTIONS[state.institutions];
  const qa  = QA_OPTIONS[qaKey];

  let silver = STARTING_SILVER;
  let rep    = STARTING_REP;
  let defects = 0;

  for (const rec of state.history) {
    const out = computeOutcome(cfg, buyerMult(rec.buyerType), qa, rep, rec);
    silver += out.roundProfit;
    rep     = clamp(rep + out.repChange, 0, 100);
    if (out.isDefective) defects++;
  }

  return { silver: Math.round(silver), reputation: Math.round(rep), defects };
}

function computeStrategyComparison() {
  return {
    none:   replayWithFixedQA('none'),
    basic:  replayWithFixedQA('basic'),
    strict: replayWithFixedQA('strict'),
    actual: { silver: state.silver, reputation: state.reputation,
              defects: state.defectiveShipments },
  };
}

// ── Per-round explanation ─────────────────────────────────────

const LEGAL_NOUN = {
  'Palace fine': 'a palace fine',
  'Contract penalty': 'a contract penalty',
  'Claim settlement': 'a claim',
  'Lawsuit settlement': 'a lawsuit',
};

const TIER_CHANGE = {
  'medium>low':  'Your reputation is now below 40. Revenue is cut, defects cost more reputation, and fines or lawsuits are more likely.',
  'high>low':    'Your reputation is now below 40. Revenue is cut, defects cost more reputation, and fines or lawsuits are more likely.',
  'low>medium':  'Your reputation is back to 40 or more, so low-reputation penalties no longer apply.',
  'high>medium': 'Your reputation is now 80 or below. Defects will cost more reputation points and are more likely to result in fines or lawsuits.',
  'medium>high': 'Your reputation is now above 80. Defects cost fewer reputation points and are less likely to result in fines or lawsuits.',
  'low>high':    'Your reputation is now above 80. Defects cost fewer reputation points and are less likely to result in fines or lawsuits.',
};

function repDropReasons(rec, tierBefore) {
  const weak = state.institutions === 'weak';
  const reasons = [];
  reasons.push(weak ? 'word of bad copper travels fast in the bazaar'
                    : 'drops are smaller in this market, because courts do most of the punishing');
  if (rec.buyerType === 'temple')  reasons.push('this buyer keeps records, so the drop is even larger');
  if (rec.buyerType === 'guild')   reasons.push('especially since this buyer compares notes with others');
  if (rec.buyerType === 'foreign') reasons.push('this buyer is leaving, so few people will hear of it');
  if (tierBefore === 'low')  reasons.push('drops are largest below 40');
  if (tierBefore === 'high') reasons.push('a reputation above 80 softens the blow');
  return reasons;
}

function buildWhyLines(rec) {
  const cfg  = INSTITUTIONS[state.institutions];
  const m    = buyerMult(rec.buyerType);
  const qa   = QA_OPTIONS[rec.qaKey];
  const info = buyerInfo(rec.buyerType);
  const tierBefore = getRepTier(rec.repBefore);
  const tierAfter  = getRepTier(rec.repAfter);
  const lines = [];

  if (rec.isDefective) {
    lines.push(`${qa.label} lets ${DEFECT_ODDS[rec.qaKey]} shipments through with a defect. This shipment was one of them.`);
    lines.push(`The buyer took a refund of ${rec.refund} silver.`);
    const legalP = formatPct(penaltyChance(cfg, m, tierBefore));
    const noun   = LEGAL_NOUN[info.legalLabel];
    if (rec.lawsuitFiled) {
      lines.push(`With this buyer and your reputation, the chance that a defect brings ${noun} was ${legalP}. It happened: ${rec.lawsuitCost} silver.`);
    } else {
      lines.push(`With this buyer and your reputation, the chance that a defect brings ${noun} was ${legalP}. It did not happen this time.`);
    }
  } else {
    lines.push(`${qa.label} lets ${DEFECT_ODDS[rec.qaKey]} shipments through with a defect. This one passed.`);
  }

  if (rec.revenuePenalty > 0) {
    lines.push(`Revenue was cut by ${rec.revenuePenalty} silver because your reputation was below 40 when you shipped.`);
  }

  const delta = rec.repAfter - rec.repBefore;
  if (delta === 0 && rec.repAfter === 0) {
    lines.push('Reputation is already at 0, the lowest it can go.');
  } else if (delta === 0 && rec.repAfter === 100) {
    lines.push('Reputation is already at the maximum of 100.');
  } else if (delta === 0) {
    lines.push('Reputation did not change: this buyer is leaving, so few people will hear how the delivery went.');
  } else if (rec.isDefective) {
    lines.push(`Reputation fell ${-delta} points: ${repDropReasons(rec, tierBefore).join('; ')}.`);
  } else {
    const note = rec.buyerType === 'foreign' ? ', less than usual because few people will hear about this buyer'
               : rec.buyerType === 'guild'   ? ', a larger gain because this buyer is unusually connected'
               : '';
    lines.push(`Reputation rose ${delta} points for a clean delivery${note}.`);
  }

  if (tierAfter !== tierBefore) lines.push(TIER_CHANGE[tierBefore + '>' + tierAfter]);
  return lines;
}

// ── Strategy classification ───────────────────────────────────

/*
  Best pure strategy by expected value, computed offline via Monte
  Carlo over each institution's parameters. See plan verification
  step. These are constants in shipped code, not runtime simulation.
*/
const EX_ANTE_OPTIMAL = { weak: 'basic', strong: 'basic' };

function classifyRevealedStrategy() {
  const counts = { none: 0, basic: 0, strict: 0 };
  state.history.forEach(r => counts[r.qaKey]++);

  let dominant = 'basic';
  let max = -1;
  for (const k of ['none', 'basic', 'strict']) {
    if (counts[k] > max) { max = counts[k]; dominant = k; }
  }
  // call it "mixed" if the dominant choice is less than half the rounds
  if (max < TOTAL_ROUNDS / 2) dominant = 'mixed';

  const weights = { none: 0, basic: 1, strict: 2 };
  const cautionIndex =
    state.history.reduce((s, r) => s + weights[r.qaKey], 0) / state.history.length;

  // Adaptive: did QA strictly increase after at least one defect round?
  let adaptive = false;
  for (let i = 1; i < state.history.length; i++) {
    if (state.history[i - 1].isDefective &&
        weights[state.history[i].qaKey] > weights[state.history[i - 1].qaKey]) {
      adaptive = true;
      break;
    }
  }

  // Static: same QA every round
  const isStatic = new Set(state.history.map(r => r.qaKey)).size === 1;

  const exAnteOptimal = (dominant !== 'mixed') &&
                        dominant === EX_ANTE_OPTIMAL[state.institutions];

  // Stated-vs-revealed: rough mapping from stated personality to expected dominant choice
  const personalityExpected = {
    maximizer: 'none',
    builder:   'basic',  // builders invest in QA but not necessarily strict
    minimizer: 'strict',
  };
  const statedRevealedGap = state.personalityType &&
    dominant !== 'mixed' &&
    personalityExpected[state.personalityType] !== dominant;

  // Counterparty-aware: inspected the unforgiving buyers (palace, temple) at
  // least a full QA level harder, on average, than the one-off foreign ones.
  const meanWeight = types => {
    const rs = state.history.filter(r => types.includes(r.buyerType));
    return rs.length ? rs.reduce((s, r) => s + weights[r.qaKey], 0) / rs.length : null;
  };
  const guarded = meanWeight(['palace', 'temple']);
  const oneOff  = meanWeight(['foreign']);
  const counterpartyAware = guarded !== null && oneOff !== null && guarded - oneOff >= 1;

  return { counts, dominant, cautionIndex, adaptive, isStatic, exAnteOptimal, statedRevealedGap,
           counterpartyAware };
}

// ── Expected-value (skill vs luck) ────────────────────────────

// Charge rolls are uniform over the inclusive integer range, then scaled and rounded.
function meanCharge([low, high], multiplier) {
  let total = 0;
  for (let amount = low; amount <= high; amount++) {
    total += scaledCharge(amount, multiplier);
  }
  return total / (high - low + 1);
}

function computeExpectedValue() {
  const cfg = INSTITUTIONS[state.institutions];
  let silver = STARTING_SILVER;
  // Revenue and penalty odds depend on the tier reached on each path.
  let reputationWeights = new Map([[STARTING_REP, 1]]);

  for (const rec of state.history) {
    const m = buyerMult(rec.buyerType);
    const qa = QA_OPTIONS[rec.qaKey];
    const refund = meanCharge(cfg.refundRange, m.refund);
    const penalty = meanCharge(cfg.lawsuitCostRange, m.lawsuitCost);
    const nextWeights = new Map();

    for (const [rep, weight] of reputationWeights) {
      const tier = getRepTier(rep);
      const expectedLoss = qa.defectProb * (refund + penaltyChance(cfg, m, tier) * penalty);
      silver += weight * (revenueFor(cfg, m, tier) - qa.cost - expectedLoss);

      for (const [isDefective, probability] of [[false, 1 - qa.defectProb], [true, qa.defectProb]]) {
        const nextRep = clamp(rep + reputationChange(cfg, m, tier, isDefective), 0, 100);
        nextWeights.set(nextRep, (nextWeights.get(nextRep) ?? 0) + weight * probability);
      }
    }
    reputationWeights = nextWeights;
  }

  return Math.round(silver);
}

// ── Lesson selector ───────────────────────────────────────────

const LESSON_LIBRARY = {
  deathSpiral: {
    title: 'Reputational death spiral',
    body:  'In a weak-institution market your reputation <em>is</em> the enforcement mechanism. Each defect lowers it, and a lower reputation makes the next defect cost more points. Below 40, buyers also pay less, so the fall feeds on itself until clean shipments rebuild it.',
  },
  luckyWeak: {
    title: 'You got lucky in a regime that punishes the unlucky',
    body:  'You skipped QA in a market that relies heavily on reputation and avoided a collapse this time. A streak of bad shipments could have cost you enough reputation to make QA a net gain. In a longer game, luck eventually runs out.',
  },
  reputationAsCapital: {
    title: 'Reputation as productive capital',
    body:  'Under weak institutions, QA spending is an investment as well as insurance. Inspection keeps your reputation high, which keeps buyers paying full price and makes each defect cost fewer points. That stream of full payments is part of what the QA cost buys.',
  },
  overInsurance: {
    title: 'Over-insurance under formal contracts',
    body:  'Strict QA in a strong-institution market usually costs more than it saves. The step up from Basic costs 15 silver per round and avoids about one defect every seven rounds, so each defect it prevents costs about 100 silver of inspection. A defect here costs less than that on average, even counting the chance of a lawsuit. In the strategy comparison, Basic QA every round is the best fixed choice on average.',
  },
  luckyBinary: {
    title: 'The rare, costly lawsuit missed you this time',
    body:  'Lawsuits in this market are rare but large. With No QA every round, close to half of seasons bring at least one, and each costs 150 to 300 silver, as much as one to three good rounds earn. Judge the strategy by its average over many seasons, not by this one.',
  },
  formalLiability: {
    title: 'Formal liability is the binding constraint',
    body:  'Reputation moved slowly here, but the courts did not. A single lawsuit landed the kind of blow that, in the weak-institution market, would have taken a string of bad shipments to inflict. Under strong institutions, formal liability costs a corner-cutter more than lost reputation does.',
  },
  bayesian: {
    title: 'Bayesian updating in practice',
    body:  'You raised your QA after a defect. In this game the defect rate for each QA level is fixed and known, so the defect told you nothing new about the odds. It did change your position: a lower reputation makes the next defect cost more, which can justify more inspection. In real markets the true defect rate is unknown, and a defective shipment is also evidence that the risk is higher than you assumed. A careful seller then updates two things: the QA level going forward and the estimate of the defect rate itself.',
  },
  staticStrategy: {
    title: 'A fixed strategy no matter what happened',
    body:  'You played one rule for ten rounds: your QA never changed after defects, penalties or reputation moves. That works if the rule suits the market and costs you if it does not. The comparison table above shows how each fixed rule did with your rolls.',
  },
  counterpartyAware: {
    title: 'Pricing the counterparty',
    body:  'You inspected harder for {guarded} buyers than for {oneOff} ones. That is the repeated-game logic applied buyer by buyer: reputation only disciplines a seller with counterparties who will come back, keep records, or talk. A buyer who disappears after one order cannot punish you much, while one who can penalize you or never forgets can demand your best work. In long simulations, tailoring QA to the buyer earns at least as much as the best single rule, with steadier profits.',
  },
  statedVsRevealed: {
    title: 'Stated vs. revealed preferences',
    body:  'You called yourself a {stated}, but your choices look more like a {revealed} player. Economists call this the gap between stated and revealed preference. What people say they value often differs from what they choose when money is at stake, so economists generally treat the choices as the better evidence.',
  },
  internalized: {
    title: 'You internalized the setting\'s incentives',
    body:  'The QA level you used most is the one with the best average result in {institution}. Whether you finished ahead or behind this time was luck on top of a sound choice. Over many seasons, the same strategy beats the other fixed rules on average.',
  },
  wrongRegime: {
    title: 'Beaten on average by Basic QA',
    body:  'You played {dominant} for most of the season. In {institution}, Basic QA every round has the best average of the fixed rules: it halves the defect chance (40% to 20%) for 10 silver per round, while going on to Strict\'s 5% costs another 15 silver per round and seldom pays for itself. Strict QA earns its cost mainly on the buyers who punish defects hardest.',
  },
};

// One real-world case per lesson, shown under the lesson body.
const LESSON_EXAMPLES = {
  deathSpiral:         'Arthur Andersen lost most of its audit clients within months of its 2002 indictment over Enron, and it surrendered its licenses to practice that August.',
  luckyWeak:           'Peanut Corporation of America shipped peanut products after positive salmonella tests for years. A 2008–09 outbreak was traced to its plant, the company went bankrupt in 2009, and its owner was later sentenced to 28 years in prison.',
  reputationAsCapital: 'In 1982 Johnson & Johnson recalled about 31 million bottles of Tylenol after poisonings it did not cause, at a cost of about $100 million. Tylenol regained most of its market share within a year.',
  overInsurance:       'Extended warranties on electronics are a familiar case: buyers pay for repair coverage that the maker\'s warranty, and often their credit card, already partly provide.',
  luckyBinary:         'BP drilled for years without a disaster before the Deepwater Horizon spill in 2010. The spill\'s costs to BP were over $60 billion.',
  formalLiability:     'Volkswagen\'s 2015 diesel emissions scandal cost it more than $30 billion in fines, settlements and vehicle buybacks.',
  bayesian:            'Toyota\'s production system lets any worker stop the line on spotting a defect, so one bad part triggers an immediate look at the process that made it.',
  staticStrategy:      'For years Takata received reports that its airbag inflators were rupturing, but it kept using the ammonium nitrate propellant inside them, which other makers avoided because it breaks down over time. The recall that followed, the largest in U.S. auto history, covered about 67 million inflators, and Takata filed for bankruptcy in 2017.',
  counterpartyAware:   'Suppliers to aircraft and medical-device makers work under stricter quality standards (AS9100 and ISO 13485) than suppliers selling commodity parts to one-time buyers.',
  statedVsRevealed:    'Shoppers often tell surveyors they will pay more for sustainable products, but sales data show far fewer do. Marketers call this the say-do gap.',
  internalized:        'When the National Weather Service forecasts a 30% chance of rain, the forecast is right if rain falls on about 3 of every 10 days given that forecast. One dry day does not prove it wrong, and one wet day does not prove it right.',
  wrongRegime:         'In a 2009 study across eight hospitals, a two-minute, 19-item surgical safety checklist cut deaths after major operations from 1.5% to 0.8% and complications from 11% to 7%. A cheap, routine check captured large gains without costly new equipment.',
};

// Every lesson that fits this game, most specific first. The first is the
// Key Lesson; the second, if any, is shown as "Also in your game".
function lessonCandidates(cls, comparison) {
  const inst = state.institutions;
  const lowCaution  = cls.cautionIndex < 0.7;
  const highCaution = cls.cautionIndex > 1.3;
  const repCollapsed = state.reputation < 40 ||
                       state.history.some(r => r.repAfter < 40);
  const profitable   = state.silver >= STARTING_SILVER;
  const out = [];

  // Tailoring QA to the buyer goes first: it raises QA after a defect whenever
  // a palace or temple order follows, which would otherwise read as 'adaptive'.
  if (cls.counterpartyAware) out.push('counterpartyAware');

  // Adaptive behavior is more diagnostic than the level of caution,
  // so it preempts the static high-caution lessons.
  if (cls.adaptive) out.push('bayesian');

  // Layer A: institution × strategy × outcome (most specific)
  if (inst === 'weak'   && lowCaution  && repCollapsed)            out.push('deathSpiral');
  if (inst === 'weak'   && lowCaution  && !repCollapsed)           out.push('luckyWeak');
  if (inst === 'weak'   && highCaution && profitable)              out.push('reputationAsCapital');
  if (inst === 'strong' && highCaution)                            out.push('overInsurance');
  if (inst === 'strong' && lowCaution  && state.lawsuits === 0)    out.push('luckyBinary');
  if (inst === 'strong' && lowCaution  && state.lawsuits >  0)     out.push('formalLiability');

  // Layer B: static behavior (adaptive already handled above)
  if (cls.isStatic) out.push('staticStrategy');

  // Layer C: stated vs revealed preferences
  if (cls.statedRevealedGap) out.push('statedVsRevealed');

  // Layer D: regime fit (always fires)
  out.push(cls.exAnteOptimal ? 'internalized' : 'wrongRegime');
  return out;
}

function selectKeyLesson(cls, comparison) {
  return lessonCandidates(cls, comparison)[0];
}

function fillLesson(key, cls) {
  const cfg = INSTITUTIONS[state.institutions];
  return LESSON_LIBRARY[key].body
    .replace('{stated}',      state.personalityType ? PERSONALITY_LABELS[state.personalityType] : '')
    .replace('{revealed}',    revealedLabel(cls.dominant))
    .replace('{institution}', cfg.name)
    .replace('{guarded}',     buyerInfo('palace').label + ' and ' + buyerInfo('temple').label)
    .replace('{oneOff}',      buyerInfo('foreign').label)
    .replace('{dominant}',    cls.dominant === 'mixed' ? 'a mix of QA levels' : QA_OPTIONS[cls.dominant].label);
}

// A sentence or two built from this game's own events.
function seasonRecap() {
  const h = state.history;
  const expDefects = Math.round(h.reduce((s, r) => s + QA_OPTIONS[r.qaKey].defectProb, 0) * 10) / 10;
  const low   = h.reduce((a, r) => (r.repAfter < a.repAfter ? r : a), h[0]);
  const worst = h.reduce((a, r) => (r.roundProfit < a.roundProfit ? r : a), h[0]);
  const legal = state.lawsuits === 1 ? '1 fine, claim, or lawsuit' : state.lawsuits + ' fines, claims, or lawsuits';
  const shipments = state.defectiveShipments === 1 ? '1 defective shipment'
                                                   : state.defectiveShipments + ' defective shipments';
  return `In your season: ${shipments} (your choices would average ${expDefects}), ` +
         `${legal}, and a lowest reputation of ${low.repAfter} after round ${low.round}. ` +
         `Your worst round was round ${worst.round}: ${worst.roundProfit >= 0 ? '+' : ''}${worst.roundProfit} ◆ ` +
         `from a ${buyerInfo(worst.buyerType).label} buyer.`;
}

// ── Screen renderers ───────────────────────────────────────────

function renderRoundScreen() {
  const cfg     = INSTITUTIONS[state.institutions];
  const repTier = getRepTier(state.reputation);

  setText('round-num',  state.round);
  setText('inst-badge', cfg.name);
  setText('stat-silver', state.silver + ' ◆');
  setText('stat-rep',    state.reputation);
  setTierTag('stat-rep-tier', state.reputation);

  // The QA primer opens on round 1 and stays available, closed, after that.
  document.getElementById('qa-primer').open = state.round === 1;

  const buyer = currentBuyer();
  const info  = buyerInfo(buyer.type);
  const m = buyerMult(buyer.type);
  const [lowRefund, highRefund] = cfg.refundRange.map(amount => scaledCharge(amount, m.refund));
  const odds = formatPct(penaltyChance(cfg, m, repTier));
  setText('buyer-refund', `The buyer takes a refund of ${lowRefund} to ${highRefund} silver, depending on how bad the shipment is.`);
  setText('buyer-penalty', `There is a ${odds} chance of ${LEGAL_NOUN[info.legalLabel]}.`);
  setText('flavor-text', buyer.text);
  setText('buyer-icon',  info.icon);
  setText('buyer-label', info.label + ' buyer');
  setText('buyer-desc',  info.desc);
  document.getElementById('buyer-card').dataset.buyer = buyer.type;
  renderPortrait('buyer-portrait', buyer.type, 'neutral');

  document.getElementById('progress-fill').style.width =
    ((state.round - 1) / TOTAL_ROUNDS * 100) + '%';

  // Restore or default the QA selection and refresh the pre-send summary
  selectOption('qa-selector', state.selectedQA || 'basic');
  updatePreSendSummary();

  // Sparkline shows after at least one round
  const sparkWrap = document.getElementById('sparkline-wrap-round');
  if (state.history.length > 0) {
    sparkWrap.classList.remove('hidden');
    renderSparkline('sparkline-round', state.history.map(r => r.roundProfit), -1);
  } else {
    sparkWrap.classList.add('hidden');
  }
}

function renderOutcomeScreen(rec) {
  setText('outcome-round', rec.round);

  // Banner
  const banner  = document.getElementById('outcome-banner');
  const iconEl  = document.getElementById('outcome-icon');
  const titleEl = document.getElementById('outcome-title');
  const subEl   = document.getElementById('outcome-sub');

  const info     = buyerInfo(rec.buyerType);
  const reaction = rec.lawsuitFiled ? 'legal' : rec.isDefective ? 'defect' : 'clean';

  if (rec.isDefective) {
    banner.className  = 'outcome-banner outcome-bad';
    iconEl.textContent  = '✗';
    titleEl.textContent = 'Defective Shipment!';
  } else {
    banner.className  = 'outcome-banner outcome-good';
    iconEl.textContent  = '✓';
    titleEl.textContent = 'Good Shipment';
  }
  subEl.textContent = info.react[reaction];

  setText('outcome-buyer-icon',  info.icon);
  setText('outcome-buyer-label', info.label + ' buyer');
  document.getElementById('outcome-buyer').dataset.buyer = rec.buyerType;
  renderPortrait('outcome-portrait', rec.buyerType,
                 { clean: 'warm', defect: 'concerned', legal: 'firm' }[reaction]);
  setText('ld-lawsuit-label', info.legalLabel);
  setText('lawsuit-title',    info.legalAlert);

  // Ledger rows. Revenue shows the full-reputation price so the penalty row
  // below it, and every other row, sums to Round Profit.
  setLedgerCell('ld-revenue', '+' + (rec.revenue + rec.revenuePenalty) + ' ◆', 'positive');

  setRowVisible('ld-rev-penalty-row', rec.revenuePenalty > 0);
  if (rec.revenuePenalty > 0)
    setLedgerCell('ld-rev-penalty', '−' + rec.revenuePenalty + ' ◆', 'negative');

  setLedgerCell('ld-qa-cost',
    rec.qaCost > 0 ? '−' + rec.qaCost + ' ◆' : '0 ◆',
    rec.qaCost > 0 ? 'negative' : '');

  setRowVisible('ld-refund-row', rec.refund > 0);
  if (rec.refund > 0)
    setLedgerCell('ld-refund', '−' + rec.refund + ' ◆', 'negative');

  setRowVisible('ld-lawsuit-row', rec.lawsuitCost > 0);
  if (rec.lawsuitCost > 0)
    setLedgerCell('ld-lawsuit', '−' + rec.lawsuitCost + ' ◆', 'negative');

  const totalEl = document.getElementById('ld-total');
  totalEl.textContent = (rec.roundProfit >= 0 ? '+' : '') + rec.roundProfit + ' ◆';
  totalEl.className   = rec.roundProfit >= 0 ? 'positive' : 'negative';

  // Reputation meter
  setText('rep-before', rec.repBefore);
  setText('rep-after',  rec.repAfter);

  // Reputation stops at 0 and 100, so show the change between the two numbers beside it.
  const repDelta = rec.repAfter - rec.repBefore;
  const deltaEl = document.getElementById('rep-delta');
  deltaEl.textContent = (repDelta >= 0 ? '(+' : '(') + repDelta + ')';
  deltaEl.className   = 'rep-delta ' + (rec.repChange >= 0 ? 'positive' : 'negative');

  const repBar    = document.getElementById('rep-bar');
  const afterTier = getRepTier(rec.repAfter);
  repBar.style.width = rec.repAfter + '%';
  repBar.className   = 'rep-bar-fill rep-bar-' + afterTier;
  setTierTag('rep-tier-after', rec.repAfter);

  // Why this happened
  const whyEl = document.getElementById('outcome-why');
  whyEl.innerHTML = '';
  buildWhyLines(rec).forEach(line => {
    const li = document.createElement('li');
    li.textContent = line;
    whyEl.appendChild(li);
  });

  // Lawsuit alert
  const lawsuitBox = document.getElementById('lawsuit-box');
  if (rec.lawsuitFiled) {
    lawsuitBox.classList.remove('hidden');
    setText('lawsuit-desc',
      'A ' + info.legalLabel.toLowerCase() + ' of ' + rec.lawsuitCost + ' silver has been demanded.');
  } else {
    lawsuitBox.classList.add('hidden');
  }

  // Sparkline — highlight the current round's bar
  renderSparkline('sparkline-outcome', state.history.map(r => r.roundProfit), state.history.length - 1);

  // Next button label
  document.getElementById('btn-next').textContent =
    state.round >= TOTAL_ROUNDS ? 'View Final Ledger →' : 'Next Round →';
}

function renderDebriefScreen() {
  const cfg = INSTITUTIONS[state.institutions];
  setText('debrief-inst-name', cfg.name);

  // Final stats
  const silverEl = document.getElementById('db-silver');
  silverEl.textContent = state.silver + ' ◆';
  silverEl.className   = 'final-stat-value ' + (state.silver >= STARTING_SILVER ? 'positive' : 'negative');

  const repEl = document.getElementById('db-rep');
  repEl.textContent = state.reputation;
  repEl.className   = 'final-stat-value rep-text-' + getRepTier(state.reputation);

  setText('db-defects',  state.defectiveShipments + ' / ' + TOTAL_ROUNDS);
  setText('db-lawsuits', state.lawsuits);

  // Sparkline (no highlight)
  renderSparkline('sparkline-debrief', state.history.map(r => r.roundProfit), -1);

  // Trend charts: silver and reputation after each round, round 0 = start
  renderTrendChart('db-chart-silver',
    [STARTING_SILVER].concat(state.history.map(r => r.silverAfter)),
    { name: 'Silver', unit: ' silver', refs: [{ v: STARTING_SILVER, label: 'Start' }] });
  renderTrendChart('db-chart-rep',
    [STARTING_REP].concat(state.history.map(r => r.repAfter)),
    { name: 'Reputation', unit: '', min: 0, max: 100,
      refs: [{ v: 80, label: '80' }, { v: 40, label: '40' }] });

  const cls        = classifyRevealedStrategy();
  const comparison = computeStrategyComparison();
  const expected   = computeExpectedValue();

  // ── Layer 1: Revealed strategy (descriptive) ──────────────
  renderRevealedStrategy(cls);

  // ── Layer 2: Strategy comparison table ────────────────────
  renderStrategyComparison(comparison);

  // ── Layer 3: Skill vs. luck ───────────────────────────────
  renderSkillVsLuck(expected);

  // ── Volatility (kept, tightened) ──────────────────────────
  const profits = state.history.map(r => r.roundProfit);
  const mean    = profits.reduce((a, b) => a + b, 0) / profits.length;
  const stdDev  = Math.sqrt(profits.reduce((a, b) => a + (b - mean) ** 2, 0) / profits.length);
  const minP    = Math.min(...profits);
  const maxP    = Math.max(...profits);
  const volDesc = stdDev < 15 ? 'low' : stdDev < 35 ? 'moderate' : 'high';

  document.getElementById('db-volatility').innerHTML =
    `<p>Round profits ranged from <strong>${minP}</strong> to <strong>${maxP}</strong> ◆ ` +
    `(standard deviation <strong>${Math.round(stdDev)}</strong>), which is <strong>${volDesc} volatility</strong>.</p>` +
    `<p>${ { low:      'Low volatility means your downside was contained, but you may have left expected value on the table by over-insuring.',
             moderate: 'You had some good rounds and some bad ones, which is typical of a strategy that takes measured risks.',
             high:     'Large swings mean a single bad round can undo several good ones.' }[volDesc] }</p>`;

  // ── Personality (only if there is a real gap) ─────────────
  const persSection = document.getElementById('db-personality-section');
  if (state.personalityType && cls.statedRevealedGap) {
    persSection.classList.remove('hidden');
    const stated   = PERSONALITY_LABELS[state.personalityType];
    const revealed = revealedLabel(cls.dominant);
    document.getElementById('db-personality').innerHTML =
      `<p>You identified as a <strong>${stated}</strong>, but your choices look more like a <strong>${revealed}</strong> ` +
      `(${cls.counts.none} No QA, ${cls.counts.basic} Basic, ${cls.counts.strict} Strict).</p>`;
  } else if (state.personalityType) {
    persSection.classList.remove('hidden');
    const stated = PERSONALITY_LABELS[state.personalityType];
    document.getElementById('db-personality').innerHTML =
      `<p>You identified as a <strong>${stated}</strong>, and your choices were broadly consistent with that.</p>`;
  } else {
    persSection.classList.add('hidden');
  }

  // ── Layer 4: One targeted lesson ──────────────────────────
  const keys   = lessonCandidates(cls, comparison);
  const key    = keys[0];
  const lesson = LESSON_LIBRARY[key];
  const second = keys[1];

  document.getElementById('db-insights').innerHTML =
    `<h4 class="lesson-title">${lesson.title}</h4>` +
    `<p>${fillLesson(key, cls)}</p>` +
    `<p class="lesson-recap">${seasonRecap()}</p>` +
    `<p class="lesson-example"><strong>Real-world example:</strong> ${LESSON_EXAMPLES[key]}</p>` +
    (second
      ? `<div class="lesson-second"><h4 class="lesson-title">Also in your game: ${LESSON_LIBRARY[second].title}</h4>` +
        `<p>${fillLesson(second, cls)}</p></div>`
      : '') +
    `<p class="lesson-coda"><em>${
      state.institutions === 'weak'
        ? 'Reputation does most of the enforcing when courts are weak. Buyers spread word of bad shipments, which can reduce what other buyers will pay you.'
        : 'Under strong institutions, formal contracts substitute for reputation. Courts make a seller pay for a bad shipment, and one lawsuit can cost more than several refunds.'
    }</em></p>`;
}

function renderRevealedStrategy(cls) {
  const el = document.getElementById('db-revealed');
  if (!el) return;
  const dominantLabel = cls.dominant === 'mixed' ? 'mixed' : QA_OPTIONS[cls.dominant].label;
  const adapt = cls.adaptive ? 'adaptive (raised QA after a defect)'
              : cls.isStatic ? 'static (same choice every round)'
              : 'varied (no clear adaptive pattern)';
  el.innerHTML =
    `<p>You played a <strong>${dominantLabel.toLowerCase()}</strong>, ${adapt} strategy. ` +
    `Caution index: <strong>${cls.cautionIndex.toFixed(2)}</strong> on a 0–2 scale ` +
    `(0 = always No QA, 2 = always Strict QA).</p>` +
    `<p>QA mix: ${cls.counts.none} No QA · ${cls.counts.basic} Basic · ${cls.counts.strict} Strict.</p>`;
}

function renderStrategyComparison(c) {
  const el = document.getElementById('db-strategy-table');
  if (!el) return;

  const rows = [
    { key: 'none',   label: 'Skip QA every round',   data: c.none },
    { key: 'basic',  label: 'Basic QA every round',  data: c.basic },
    { key: 'strict', label: 'Strict QA every round', data: c.strict },
    { key: 'actual', label: 'Your actual choices',   data: c.actual },
  ];
  const bestSilver = Math.max(...rows.map(r => r.data.silver));
  const exAnte     = EX_ANTE_OPTIMAL[state.institutions];

  let html = '<table class="strategy-table"><thead><tr>' +
             '<th>Strategy</th><th>Defects</th><th>Final silver</th><th>Final reputation</th>' +
             '</tr></thead><tbody>';
  for (const r of rows) {
    const cls = [];
    if (r.key === 'actual')                    cls.push('your-row');
    if (r.data.silver === bestSilver)          cls.push('best-silver');
    if (r.key === exAnte)                      cls.push('ex-ante-optimal');
    const badges = [];
    if (r.data.silver === bestSilver) badges.push('<span class="badge badge-run">Best in this run</span>');
    if (r.key === exAnte)             badges.push('<span class="badge badge-ev">Best fixed choice on average</span>');
    html += `<tr class="${cls.join(' ')}">` +
            `<td>${r.label}${badges.length ? ' ' + badges.join(' ') : ''}</td>` +
            `<td>${r.data.defects}</td>` +
            `<td>${r.data.silver} ◆</td>` +
            `<td>${r.data.reputation}</td></tr>`;
  }
  html += '</tbody></table>';
  html += `<p class="table-note">How to read a row: each round has one dice roll for the defect. ` +
          `A roll that sinks No QA can still pass Basic or Strict QA, so stricter rows show fewer defects. ` +
          `Fewer defects mean fewer refunds and a higher reputation, but each round also pays that row's QA cost. ` +
          `Final silver is the silver you started with plus revenue, less QA costs, refunds, and any additional penalties.</p>` +
          `<p class="table-note"><strong>Best in this run</strong> marks the row that finishes with the most silver using the same rolls for defects that you had. ` +
          `<strong>Best fixed choice on average</strong> marks the QA level that earns the most on average in this market when used every round across many seasons.</p>`;
  el.innerHTML = html;
}

function renderSkillVsLuck(expected) {
  const el = document.getElementById('db-skill-luck');
  if (!el) return;
  const luck = state.silver - expected;
  const expDefects = state.history.reduce((s, r) => s + QA_OPTIONS[r.qaKey].defectProb, 0);
  const expDefectsText = (Math.round(expDefects * 10) / 10).toString();
  const frame = luck === 0
    ? 'Your result matched the average to the nearest silver.'
    : `Your rolls left you <strong>${Math.abs(luck)} silver ${luck > 0 ? 'above' : 'below'} the average</strong> for those choices.`;
  el.innerHTML =
    `<p>Average final silver with fresh rolls (expected value) is <strong id="db-expected-silver">${expected}</strong>. ` +
    `You finished with <strong>${state.silver} silver</strong>. ${frame}</p>` +
    `<p>This average keeps your buyers and the order of your QA choices the same. That includes any QA changes you made in response to a defect, even in replays where the defect never occurs, so the average is not necessarily an exact comparison.</p>` +
    `<p>Your choices would produce about <strong>${expDefectsText}</strong> defective shipments in ${TOTAL_ROUNDS} rounds on average. ` +
    `You had <strong>${state.defectiveShipments}</strong>.</p>`;
}

function revealedLabel(dominant) {
  if (dominant === 'mixed')  return 'Mixed-Strategy player';
  if (dominant === 'none')   return 'Short-Term Maximizer';
  if (dominant === 'basic')  return 'Reputation Builder';
  if (dominant === 'strict') return 'Risk Minimizer';
  return 'player';
}

const STRATEGY_LABEL = {
  none:   'Pure No QA',
  basic:  'Pure Basic QA',
  strict: 'Pure Strict QA',
  mixed:  'Mixed strategy',
};

function buildSummaryText() {
  const cfg        = INSTITUTIONS[state.institutions];
  const cls        = classifyRevealedStrategy();
  const comparison = computeStrategyComparison();
  const expected   = computeExpectedValue();
  const lessonKey  = selectKeyLesson(cls, comparison);
  const lessonTitle = LESSON_LIBRARY[lessonKey].title;

  const revealedStrategy = STRATEGY_LABEL[cls.dominant] || 'Mixed strategy';

  const lines = [
    'CUNEIFORM CAPITALISM SIMULATION RUN',
    'Market: ' + cfg.name,
  ];
  if (state.personalityType) {
    lines.push('Stated Philosophy: ' + PERSONALITY_LABELS[state.personalityType]);
  }
  lines.push('Revealed Strategy: ' + revealedStrategy);
  lines.push('');
  lines.push('-- FINAL LEDGER --');
  lines.push('Final Silver: ' + state.silver);
  lines.push('Final Reputation: ' + state.reputation);
  lines.push('Defective Shipments: ' + state.defectiveShipments + ' / ' + TOTAL_ROUNDS);
  lines.push('Additional Penalties: ' + state.lawsuits);
  const mix = {};
  state.history.forEach(r => {
    const label = buyerInfo(r.buyerType).label;
    mix[label] = (mix[label] || 0) + 1;
  });
  lines.push('Buyers Served: ' + Object.entries(mix).map(([k, n]) => n + ' ' + k).join(', '));
  lines.push('');
  lines.push(`You finished with ${state.silver} silver. With the same buyers and QA choices, fresh rolls average ${expected} silver.`);
  lines.push('Key Lesson Triggered: "' + lessonTitle + '"');

  return lines.join('\n');
}

function copySummary() {
  trackEvent('copy-summary', 'Copied results summary');
  const text = buildSummaryText();
  const btn  = document.getElementById('btn-copy-summary');
  const originalLabel = btn ? btn.textContent : 'Copy Summary';

  const flash = (label) => {
    if (!btn) return;
    btn.textContent = label;
    setTimeout(() => { btn.textContent = originalLabel; }, 1500);
  };

  const fallback = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity  = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      flash(ok ? 'Copied!' : 'Copy failed');
    } catch (e) {
      flash('Copy failed');
    }
  };

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(
      () => flash('Copied!'),
      () => fallback()
    );
  } else {
    fallback();
  }
}

// ── Sparkline renderer ─────────────────────────────────────────

function renderSparkline(containerId, profits, highlightIndex) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';

  // Expose the same data non-visually so meaning isn't carried by colour
  // alone (WCAG 1.4.1 / 1.1.1).
  container.setAttribute('role', 'img');
  if (profits.length === 0) {
    container.setAttribute('aria-label', 'Profit history: no rounds played yet.');
    // Show placeholder bars while no history yet
    for (let i = 0; i < TOTAL_ROUNDS; i++) {
      const bar = document.createElement('div');
      bar.className = 'spark-placeholder';
      bar.setAttribute('aria-hidden', 'true');
      container.appendChild(bar);
    }
    return;
  }

  container.setAttribute('aria-label', 'Profit by round: ' +
    profits.map((p, i) => 'round ' + (i + 1) + ' ' + (p >= 0 ? '+' : '') + p + ' silver').join(', ') + '.');

  const maxAbs      = Math.max(...profits.map(Math.abs), 1);
  const maxBarHeight = 48; // px

  profits.forEach((profit, i) => {
    const bar    = document.createElement('div');
    bar.className = 'spark-bar ' + (profit >= 0 ? 'positive' : 'negative');
    if (i === highlightIndex) bar.classList.add('current');
    bar.style.height = Math.max(4, Math.round(Math.abs(profit) / maxAbs * maxBarHeight)) + 'px';
    bar.title        = 'Round ' + (i + 1) + ': ' + (profit >= 0 ? '+' : '') + profit + ' ◆';
    container.appendChild(bar);
  });
}

// ── Trend chart (one series, one axis) ────────────────────────

function renderTrendChart(containerId, values, opts) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const W = 320, H = 156, L = 38, R = 10, T = 10, B = 30;
  let lo = opts.min, hi = opts.max;
  if (lo === undefined || hi === undefined) {
    const all = values.concat(opts.refs.map(r => r.v));
    const span = Math.max(...all) - Math.min(...all) || 50;
    lo = Math.floor((Math.min(...all) - span * 0.1) / 10) * 10;
    hi = Math.ceil((Math.max(...all) + span * 0.1) / 10) * 10;
  }
  const x = i => L + i * (W - L - R) / (values.length - 1);
  const y = v => T + (hi - v) * (H - T - B) / (hi - lo);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'trend-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', opts.name + ' after each round: start ' + values[0] + opts.unit + ', ' +
    values.slice(1).map((v, i) => 'round ' + (i + 1) + ' ' + v).join(', ') + '.');

  const add = (tag, attrs, text) => {
    const n = document.createElementNS(ns, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text !== undefined) n.textContent = text;
    svg.appendChild(n);
    return n;
  };

  // Axis labels and reference lines (recessive)
  add('text', { x: L - 6, y: y(hi) + 4, class: 'trend-axis', 'text-anchor': 'end' }, hi);
  add('text', { x: L - 6, y: y(lo) + 4, class: 'trend-axis', 'text-anchor': 'end' }, lo);
  add('line', { x1: L, x2: W - R, y1: y(lo), y2: y(lo), class: 'trend-base' });
  for (const r of opts.refs) {
    add('line', { x1: L, x2: W - R, y1: y(r.v), y2: y(r.v), class: 'trend-ref' });
    add('text', { x: L - 6, y: y(r.v) + 4, class: 'trend-axis', 'text-anchor': 'end' }, r.label);
  }
  [0, 5, 10].forEach(i => {
    if (i < values.length)
      add('text', { x: x(i), y: H - 6, class: 'trend-axis', 'text-anchor': 'middle' }, i === 0 ? 'Start' : 'R' + i);
  });

  add('polyline', { points: values.map((v, i) => x(i) + ',' + y(v)).join(' '), class: 'trend-line' });

  values.forEach((v, i) => {
    const g = document.createElementNS(ns, 'g');
    g.setAttribute('class', 'trend-point');
    const hit = document.createElementNS(ns, 'circle');
    hit.setAttribute('cx', x(i)); hit.setAttribute('cy', y(v)); hit.setAttribute('r', 10);
    hit.setAttribute('class', 'trend-hit');
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(v)); dot.setAttribute('r', 4);
    dot.setAttribute('class', 'trend-dot');
    const title = document.createElementNS(ns, 'title');
    title.textContent = (i === 0 ? 'Start' : 'Round ' + i) + ': ' + v + opts.unit;
    g.appendChild(title); g.appendChild(hit); g.appendChild(dot);
    svg.appendChild(g);
  });

  // Direct label on the last point only
  const last = values.length - 1;
  add('text', { x: x(last) - 6, y: y(values[last]) - 8, class: 'trend-label', 'text-anchor': 'end' },
      values[last]);

  el.innerHTML = '';
  el.appendChild(svg);
}

// ── DOM helpers ───────────────────────────────────────────────

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

// Show the buyer's portrait, or a lettered placeholder tile until the art
// for this market is marked ready (or if an image fails to load).
function renderPortrait(prefix, type, expression) {
  const img = document.getElementById(prefix + '-img');
  const ph  = document.getElementById(prefix + '-ph');
  const showPlaceholder = () => { img.hidden = true; ph.hidden = false; };

  ph.textContent = buyerInfo(type).label.charAt(0);
  if (PORTRAITS_READY[state.institutions]) {
    img.onerror = showPlaceholder;
    img.src     = `assets/portraits/${state.institutions}_${type}_${expression}.webp`;
    img.hidden  = false;
    ph.hidden   = true;
  } else {
    img.removeAttribute('src');
    showPlaceholder();
  }
}

function setLedgerCell(id, text, className) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text;
  el.className   = className || '';
}

function setRowVisible(rowId, visible) {
  const row = document.getElementById(rowId);
  if (row) row.style.display = visible ? '' : 'none';
}

function selectOption(selectorId, value) {
  const container = document.getElementById(selectorId);
  if (!container) return;
  container.querySelectorAll('.option-card').forEach(card => {
    const isSelected = card.dataset.value === value;
    card.classList.toggle('selected', isSelected);
    // Keep the ARIA radio state and roving tabindex in sync (WCAG 4.1.2)
    if (card.getAttribute('role') === 'radio') {
      card.setAttribute('aria-checked', isSelected ? 'true' : 'false');
      card.tabIndex = isSelected ? 0 : -1;
    }
  });
}

// Keyboard operability for the div-based radio groups (WCAG 2.1.1).
// Enter/Space selects the focused card (reusing its onclick); arrows move
// focus within the group and select the newly focused card.
function initOptionCards() {
  document.querySelectorAll('[role="radiogroup"]').forEach(group => {
    const cards = Array.from(group.querySelectorAll('.option-card'));
    group.addEventListener('keydown', e => {
      const current = document.activeElement;
      const idx = cards.indexOf(current);
      if (idx === -1) return;

      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        current.click();
        return;
      }

      let nextIdx = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % cards.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (idx - 1 + cards.length) % cards.length;
      if (nextIdx === null) return;

      e.preventDefault();
      const next = cards[nextIdx];
      next.focus();
      next.click();   // arrow-navigating a radio group also selects
    });
  });
}

document.addEventListener('DOMContentLoaded', initOptionCards);

// ── Reputation info disclosure ─────────────────────────────────

function toggleRepInfo() {
  const btn   = document.getElementById('rep-info-btn');
  const panel = document.getElementById('rep-info-panel');
  if (!btn || !panel) return;
  const isOpen = !panel.classList.contains('hidden');
  if (isOpen) closeRepInfo();
  else {
    panel.classList.remove('hidden');
    btn.setAttribute('aria-expanded', 'true');
  }
}

function closeRepInfo() {
  const btn   = document.getElementById('rep-info-btn');
  const panel = document.getElementById('rep-info-panel');
  if (!btn || !panel) return;
  panel.classList.add('hidden');
  btn.setAttribute('aria-expanded', 'false');
}

document.addEventListener('click', e => {
  const btn   = document.getElementById('rep-info-btn');
  const panel = document.getElementById('rep-info-panel');
  if (!btn || !panel || panel.classList.contains('hidden')) return;
  if (!panel.contains(e.target) && e.target !== btn) closeRepInfo();
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeRepInfo();
});

function selectQAOption(value) {
  selectOption('qa-selector', value);
  updatePreSendSummary();
}

function updatePreSendSummary() {
  const selected = document.querySelector('#qa-selector .option-card.selected');
  const qaKey = selected ? selected.dataset.value : 'basic';
  const qa  = QA_OPTIONS[qaKey];
  const rev = getExpectedRevenue();
  const net = rev - qa.cost;

  document.getElementById('pre-revenue').textContent = '+' + rev + ' ◆';
  document.getElementById('pre-qa-cost').textContent = '−' + qa.cost + ' ◆';
  const netEl = document.getElementById('pre-net');
  netEl.textContent = (net >= 0 ? '+' : '') + net + ' ◆';
  netEl.className   = net >= 0 ? 'positive' : 'negative';

  setText('pre-defect', Math.round(qa.defectProb * 100) + '%');
  document.getElementById('pre-low-note')
    .classList.toggle('hidden', getRepTier(state.reputation) !== 'low');
}

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const target = document.getElementById(id);
  if (target) {
    target.classList.add('active');
    // Move focus into the newly shown screen so keyboard and screen-reader
    // users follow the view change instead of being stranded on a now-hidden
    // control (WCAG 2.4.3 Focus Order).
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }
  window.scrollTo(0, 0);
}
