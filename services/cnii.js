// CNII: an aggressive, self-tuning version of the NCI candle-pattern method.
// Same structure engine as NCI (key level, recent high/low, BRT, POI, IMB, ranges, gaps, H1 condition),
// plus extra candle triggers (rejection pin bar, engulfing) and a fixed-RR target option.
// It tries a small grid of settings on the OLDER part of the last ~2 months of M15 gold candles
// ("training"), keeps the best one, and then checks it on the most recent weeks it never saw ("unseen").
// It is only marked "recommended" if it made money on the unseen weeks too. Past results are no promise.
const B = require('./backtest');
const A = require('./analysis');
const NCI = require('./nci');

const DEFAULT = { zones: ['kl', 'brt', 'poi'], rrMin: 1.5, lookback: 6, padAtr: 0.5, rejection: true, tpMode: 'fixed', momentum: true };

const ZONESETS = [['kl', 'brt'], ['kl', 'brt', 'poi'], ['kl', 'brt', 'poi', 'imb', 'ukl']];
function grid() {
  const out = [];
  for (const zones of ZONESETS) for (const rrMin of [1.5, 2]) for (const tpMode of ['recent', 'fixed'])
    for (const rejection of [false, true]) for (const lookback of [4, 6])
      out.push({ zones, rrMin, lookback, padAtr: 0.5, rejection, tpMode, momentum: true });
  return out; // 48 combinations
}

let state = { params: { ...DEFAULT }, tunedAt: null, key: null, result: null };

const rules = (p = state.params) => ({ base: '15min', ...p });
const params = () => state.params;
const info = () => state.result;

// Plain-words description of a setting, for the Lab card and the robot summary.
function describe(p) {
  const z = p.zones.map((x) => x.toUpperCase()).join(' + ');
  return [
    `Zones: ${z}`,
    p.rejection ? 'Triggers: NCI patterns + rejection pin bar + engulfing' : 'Triggers: NCI patterns only (P1/P2/P3/SC)',
    p.tpMode === 'fixed' ? `Target: fixed ${p.rrMin}R` : `Target: recent high/low, at least ${p.rrMin}R`,
    `Zone touch within the last ${p.lookback} candles`,
  ];
}

function growth(trades, risk, start = 100) {
  let bal = start, peak = start, maxDD = 0, low = start;
  for (const t of trades.filter((x) => x.result !== 'open')) {
    const r = peak > 0 && bal <= peak * 0.8 ? Math.min(risk, 2) : risk; // same brake as Aggressive mode
    bal *= 1 + (r / 100) * t.r;
    peak = Math.max(peak, bal); low = Math.min(low, bal);
    maxDD = Math.max(maxDD, (peak - bal) / peak);
  }
  return { risk, final: A.round(bal, 2), returnPct: A.round((bal / start - 1) * 100, 1), low: A.round(low, 2), maxDD: A.round(maxDD * 100, 1) };
}

// ctx: { daily, h4, h1, m15 } candles. key: re-tune only when it changes (the API passes source + day).
function tune(ctx, { key = null, force = false } = {}) {
  if (!force && key && state.key === key && state.result) return state.result;
  const { daily, h4, h1, m15 } = ctx;
  if (!m15 || m15.length < 600) return null;
  const spread = Number(process.env.SPREAD_COST || 0.35);
  const s0 = 200, end = m15.length - 1;
  const sp = Math.floor(s0 + (end - s0) * 0.65); // same split as the Strategy Lab
  const opt = { daily, h4, h1, bars: m15, maxBars: 288, manage: { spread }, maxPerDay: 3, stopAfterLosses: 2 };
  const t0 = Date.now();
  const tried = grid().map((p) => {
    const fn = (i) => NCI.evaluate(ctx, i, rules(p));
    const tr = B.run({ ...opt, startIndex: s0, endIndex: sp, signalFn: fn });
    return { p, fn, train: tr };
  });
  // Pick on training only: needs 6+ trades, then most R, then best profit factor.
  const score = (x) => (x.train.stats.closed >= 6 ? x.train.stats.totalR : -1e9 + x.train.stats.closed);
  tried.sort((a, b) => score(b) - score(a) || (b.train.stats.profitFactor || 0) - (a.train.stats.profitFactor || 0));
  const best = tried[0];
  const test = B.run({ ...opt, startIndex: sp, endIndex: end, signalFn: best.fn });
  const trainSt = best.train.stats, testSt = test.stats;
  const positiveShare = tried.filter((x) => x.train.stats.closed >= 6 && x.train.stats.totalR > 0).length;
  const recommended = testSt.closed >= 3 && testSt.totalR > 0 && trainSt.totalR > 0;
  const weeksTest = Math.max(0.1, (m15[end].time - m15[sp].time) / 604800);
  state = {
    params: best.p, key, tunedAt: Math.floor(Date.now() / 1000),
    result: {
      params: best.p, describe: describe(best.p), tried: tried.length, positiveShare, ms: Date.now() - t0,
      from: m15[s0].time, split: m15[sp].time, to: m15[end].time, weeksTest: A.round(weeksTest, 1),
      train: trainSt, test: testSt, recommended,
      growthTest: [3, 5].map((r) => growth(test.trades, r)),
      growthAll: [3, 5].map((r) => growth([...best.train.trades, ...test.trades], r)),
      recentTrades: test.trades.slice(-6).reverse(),
      top: tried.slice(0, 5).map((x) => ({ describe: describe(x.p).join(' · '), trades: x.train.stats.closed, totalR: x.train.stats.totalR, winRate: x.train.stats.winRate })),
      verdict: !testSt.closed ? 'No trades in the unseen weeks yet: not recommended.'
        : recommended ? `Made money on the unseen weeks too (${testSt.totalR > 0 ? '+' : ''}${testSt.totalR}R on ${testSt.closed} trades). Recommended for DEMO testing.`
          : `Best on the training weeks, but it did not make money on the unseen weeks (${testSt.totalR}R). Not recommended right now.`,
      tunedAt: Math.floor(Date.now() / 1000),
    },
  };
  return state.result;
}

// Keep the chosen settings across restarts.
async function load(store) {
  const saved = await store.getSetting('cnii', null);
  if (saved && saved.params) state = { ...state, ...saved };
}
async function save(store) {
  await store.setSetting('cnii', { params: state.params, key: state.key, tunedAt: state.tunedAt, result: state.result });
}

module.exports = { DEFAULT, grid, tune, rules, params, info, describe, load, save };
