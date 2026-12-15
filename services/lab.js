// Strategy Lab: tests several strategy versions on the same gold history.
// Each one is tested on the older part of the data ("training") and then on the most recent part it
// was never tuned on ("unseen"). A strategy is only recommended if it made money on BOTH parts.
// Costs: every trade pays a spread (SPREAD_COST, default $0.35) so results are closer to real life.
const B = require('./backtest');
const { evalBreakout } = require('./breakout');
const A = require('./analysis');
const { evalM15 } = require('./m15');
const NCI = require('./nci');
const CNII = require('./cnii');
const BFX = require('./bravefx');

const STRATEGIES = [
  { id: 'gtp', name: 'Gold Trend Pullback (classic)', short: 'The course strategy: D1+H4 trend, pullback to a 2-reason zone, entry candle, 1.5 ATR stop, 1:2.', rules: {}, manage: {} },
  { id: 'gtp_be', name: 'Pullback + break-even at +1R', short: 'Same entries, but the stop moves to entry once the trade is +1R.', rules: {}, manage: { breakeven: true } },
  { id: 'gtp_overlap', name: 'Pullback, overlap hours only', short: 'Only trades when London and New York are both open (15:00–19:00 CAT).', rules: { session: 'overlap' }, manage: { breakeven: true } },
  { id: 'gtp_strict', name: 'Pullback, strict (3 reasons + engulfing/pin)', short: 'Needs 3 confluences and a real engulfing or pin bar. Fewer, pickier trades.', rules: { minConf: 3, trigger: 'strict' }, manage: { breakeven: true } },
  { id: 'gtp_rr3', name: 'Pullback, 1:3 target', short: 'Aims for 3× the risk. Wins less often, but each win is bigger.', rules: { rrMin: 3 }, manage: {} },
  { id: 'gtp_h4', name: 'Pullback, H4 trend only', short: 'Follows the H4 trend without waiting for D1 to agree. More trades.', rules: { htf: 'h4' }, manage: { breakeven: true } },
  { id: 'gtp_wide', name: 'Pullback, wider 2 ATR stop', short: 'Gives trades more room. Smaller lot size for the same risk.', rules: { atrMult: 2 }, manage: { breakeven: true } },
  { id: 'nci', name: 'NCI market structure (your coach): M15 base, H1 condition', short: 'Trend from the key level, pullback into the key level or break & retest zone, then a valid Maru pattern (P1/P2/P3). SL beyond the pullback, TP at the recent high/low, RR >= 2. Skips ranges and gaps.', type: 'nci', base: '15min', rules: { base: '15min', zones: ['kl', 'brt'], rrMin: 2 }, manage: {} },
  { id: 'nci_imb', name: 'NCI starter: key level + imbalance (M15)', short: 'The simple NCI starter strategy: same structure rules, entries at the key level or an imbalance (fair value gap) left by the pulse wave.', type: 'nci', base: '15min', rules: { base: '15min', zones: ['kl', 'imb'], rrMin: 2 }, manage: {} },
  { id: 'nci_full', name: 'NCI full toolkit: BRT + POI + CKL + UKL + IMB (M15)', short: 'Every NCI entry zone from the course: break & retest, order block (POI), key level with the H1 trend (CKL) and against it with a capped target (UKL), plus imbalance. More chances, more to master.', type: 'nci', base: '15min', rules: { base: '15min', zones: ['kl', 'brt', 'poi', 'imb', 'ukl'], rrMin: 2 }, manage: {} },
  { id: 'nci_aggr', name: 'NCI aggressive (your coach): M15, every zone, RR 1.5', short: 'Same NCI structure and patterns, but more chances: every entry zone (BRT, POI, CKL, UKL, IMB), a slightly wider zone, the pullback may touch it up to 6 candles before the pattern, and targets from 1.5R. More trades, more losers too. Pair it with Aggressive mode on the Live signals page for 3-5% risk and up to 3 trades a day.', type: 'nci', base: '15min', aggressive: true, rules: { base: '15min', zones: ['kl', 'brt', 'poi', 'imb', 'ukl'], rrMin: 1.5, lookback: 6, padAtr: 0.5 }, manage: {} },
  { id: 'cnii', name: 'CNII (self-tuned, aggressive): NCI structure + candle patterns', short: 'Built on NCI: same trend, key level and zone rules, plus rejection pin bar and engulfing triggers and a fixed-RR target option. Every day it tries 48 settings on the older weeks of the last ~2 months, keeps the best, and checks it on the most recent weeks it never saw. Up to 3 trades a day. Use with Aggressive mode.', type: 'nci', base: '15min', aggressive: true, tuned: true, get rules() { return CNII.rules(); }, manage: {} },
  { id: 'nci_h1', name: 'NCI market structure on H1 (H4 condition)', short: 'The same NCI rules one timeframe higher: fewer, bigger trades, easier to follow if you cannot watch M15.', type: 'nci', base: '1h', rules: { base: '1h', zones: ['kl', 'brt'], rrMin: 2 }, manage: {} },
  { id: 'bfx_tl', family: 'bravefx', name: 'BraveFx trend-line bounce (H1, H4 trend)', short: 'BraveFx course: H4 market structure (HH/HL or LH/LL) + 50 EMA give the direction. An H1 trend line through 2+ higher lows (or lower highs) is treated as a zone; buy/sell when price comes back to it and prints a reversal candle (hammer, engulfing, tweezer, three inside...). Stop beyond the line, target the last swing high/low or the next level, RR >= 2.', type: 'bravefx', base: '1h', rules: { base: '1h', setups: ['tl'], rrMin: 2 }, manage: {} },
  { id: 'bfx_channel', family: 'bravefx', name: 'BraveFx channel trading (H1)', short: 'Trend line + a parallel line through the highs (lows). Go long only at ascending-channel support (short at descending-channel resistance) on a reversal candle; stop beyond the channel, take profit at the other side of the channel. RR >= 1.5.', type: 'bravefx', base: '1h', rules: { base: '1h', setups: ['channel'], rrMin: 1.5 }, manage: {} },
  { id: 'bfx_sr', family: 'bravefx', name: 'BraveFx S/R break & retest (conservative trader, H1)', short: 'A support/resistance zone with 3+ touches breaks in the trend direction, price comes back to retest it, then a reversal candle: the conservative entry from the course. Avoids most fake-outs, misses some moves.', type: 'bravefx', base: '1h', rules: { base: '1h', setups: ['brt'], rrMin: 2 }, manage: {} },
  { id: 'bfx_pattern', family: 'bravefx', name: 'BraveFx chart patterns: flags, triangles, wedges, rectangles (H1)', short: 'After a strong move (flag pole) price consolidates in a flag, pennant, triangle, wedge or rectangle. Enter on a clear breakout close in the trend direction; stop beyond the pattern, target = the flag pole projected (RR >= 1.5).', type: 'bravefx', base: '1h', rules: { base: '1h', setups: ['pattern'], rrMin: 1.5 }, manage: {} },
  { id: 'bfx_plan', family: 'bravefx', name: 'BraveFx full trading plan: every setup (H1)', short: 'All BraveFx setups together (trend line, channel, break & retest, chart patterns), each needing 3+ reasons: trend, a line/level/pattern and a confirmation candle. More trades than any single setup.', type: 'bravefx', base: '1h', rules: { base: '1h', setups: ['tl', 'channel', 'brt', 'pattern'], rrMin: 1.5 }, manage: {} },
  { id: 'bfx_aggr', family: 'bravefx', name: 'BraveFx aggressive trader: breakouts without retest (M15, H1 trend)', short: 'The course\'s "aggressive trader": enter on the first strong close through S/R (2+ touches) or out of a chart pattern, without waiting for a retest. Best entries on real breakouts, but falls for fake-outs. Fixed 1.5R target, up to 3 trades a day. Use with Aggressive mode.', type: 'bravefx', base: '15min', aggressive: true, rules: { base: '15min', setups: ['brk', 'pattern', 'tl'], rrMin: 1.5, tp: 'fixed', minSr: 2 }, manage: {} },
  { id: 'lbo', name: 'London breakout of the Asian range', short: 'Different idea: trade the first London breakout of the quiet Asian range, with the H4 trend.', type: 'breakout', rules: { rrMin: 2 }, manage: { breakeven: true } },
];

// Which timeframes a strategy actually reads, worked out from its own settings (base, type, rules.htf).
// The daily briefing highlights these so you know which trends to follow. A strategy can override with `follow`.
const TF_UP = { '5min': '15min', '15min': '1h', '1h': '4h', '4h': '1day', '1day': '1week' };
function timeframes(st, { aggressive = false } = {}) {
  if (st.follow) return st.follow;
  const base = st.base || st.rules?.base || '1h';
  if (st.type === 'nci') return [
    { tf: TF_UP[base], side: true, role: 'condition: its trend sets the side (buy or sell)' },
    { tf: base, side: true, role: 'base: its trend must agree; key level, zone and Maru entry pattern' },
  ];
  if (st.type === 'bravefx') return [
    { tf: TF_UP[base], side: true, role: 'trend: market structure + 50 EMA set the side' },
    { tf: base, role: 'entry: trend line, channel, level or pattern + reversal candle' },
  ];
  if (st.type === 'breakout') return [
    { tf: '4h', side: true, role: 'trend: only break out in its direction' },
    { tf: '1h', role: 'Asian range and the breakout close' },
  ];
  // side: true = its trend decides buy or sell. The others are where you find the zone and the entry candle.
  const out = st.rules?.htf === 'h4'
    ? [{ tf: '4h', side: true, role: 'trend: sets the side' }]
    : [{ tf: '1day', side: true, role: 'trend: must agree with 4-hour' }, { tf: '4h', side: true, role: 'trend: must agree with daily' }];
  out.push({ tf: '1h', role: aggressive ? 'structure and the zone' : 'structure, zone and the entry candle' });
  if (aggressive) out.push({ tf: '15min', role: 'entry candle (aggressive mode)' });
  return out;
}

const byId = (id) => STRATEGIES.find((s) => s.id === id) || STRATEGIES[0];

function evaluator(strategy, ctx) {
  if (strategy.type === 'breakout') return (i) => evalBreakout(ctx, i, strategy.rules);
  if (strategy.type === 'nci') return (i) => NCI.evaluate(ctx, i, strategy.rules);
  if (strategy.type === 'bravefx') return (i) => BFX.evaluate(ctx, i, strategy.rules);
  return (i) => B.evalAt(ctx, i, strategy.rules);
}


// Grow a $100 account through a list of trades (each r is net of spread) at a fixed risk %.
// brake: in aggressive mode risk drops to 2% while the balance is 20%+ below its peak.
function growth(trades, riskPct, { start = 100, brake = false } = {}) {
  let bal = start, peak = start, low = start, maxDD = 0, streak = 0, worst = 0, braked = 0;
  const curve = [];
  trades.filter((t) => t.result !== 'open').forEach((t) => {
    const useBrake = brake && bal <= peak * 0.8;
    if (useBrake) braked++;
    const risk = useBrake ? 2 : riskPct;
    bal = Math.max(0, bal * (1 + (t.r * risk) / 100));
    peak = Math.max(peak, bal); low = Math.min(low, bal);
    maxDD = Math.max(maxDD, peak ? (1 - bal / peak) * 100 : 0);
    streak = t.r < 0 ? streak + 1 : 0; worst = Math.max(worst, streak);
    curve.push({ time: t.exitTime || t.time, value: A.round(bal, 2) });
  });
  return { final: A.round(bal, 2), returnPct: A.round((bal / start - 1) * 100, 1), low: A.round(low, 2), maxDrawdownPct: A.round(maxDD, 1), worstLosingStreak: worst, braked, curve };
}

// Normal (H1 entries, 2 trades/day, 1%) vs aggressive (M15 entries, 3 trades/day, 3-5%) on the same weeks.
// NCI: your coach's normal rules vs the aggressive NCI version, on the same M15 weeks.
function compareNci(ctx, strategy) {
  const { daily, h4, h1, m15 } = ctx;
  const spread = Number(process.env.SPREAD_COST || 0.35);
  const bfx = strategy.type === 'bravefx';
  const base = bfx ? (strategy.aggressive ? byId('bfx_plan') : strategy)
    : strategy.aggressive || strategy.base !== '15min' ? byId('nci') : strategy;
  const aggrSt = bfx ? byId('bfx_aggr') : strategy.id === 'cnii' ? strategy : byId('nci_aggr');
  const aggrName = bfx ? 'BraveFx aggressive' : aggrSt.id === 'cnii' ? 'CNII' : 'NCI aggressive';
  const k0 = 200, from = m15[k0].time;
  const opt = { daily, h4, h1, bars: m15, startIndex: k0, endIndex: m15.length - 1, maxBars: 288, stopAfterLosses: 2 };
  // The normal side runs on its own time frame (H1 for most BraveFx versions) over the same weeks.
  const h1Start = h1.findIndex((b) => b.time >= from);
  const normal = base.base === '1h'
    ? B.run({ daily, h4, h1, startIndex: Math.max(260, h1Start), endIndex: h1.length - 1, signalFn: evaluator(base, ctx), manage: { ...base.manage, spread }, maxPerDay: 2, stopAfterLosses: 2 })
    : B.run({ ...opt, signalFn: evaluator(base, ctx), manage: { ...base.manage, spread }, maxPerDay: 2 });
  const aggr = B.run({ ...opt, signalFn: evaluator(aggrSt, ctx), manage: { ...aggrSt.manage, spread }, maxPerDay: 3 });
  const pick = (r) => ({ ...r.stats, recent: r.trades.slice(-6).reverse() });
  const rows = [
    { id: 'normal', label: `${base.name.split(':')[0].split(' (')[0]}, 1% risk, max 2 trades/day`, risk: 1, brake: false, trades: normal.trades },
    { id: 'aggr3', label: `${aggrName}, 3% risk, max 3 trades/day, brakes on`, risk: 3, brake: true, trades: aggr.trades },
    { id: 'aggr5', label: `${aggrName}, 5% risk, max 3 trades/day, brakes on`, risk: 5, brake: true, trades: aggr.trades },
    { id: 'aggr5nb', label: `For comparison: ${aggrName} at 5% with NO drawdown brake`, risk: 5, brake: false, trades: aggr.trades },
  ].map((r) => ({ id: r.id, label: r.label, entries: 'M15', risk: r.risk, brake: r.brake, ...growth(r.trades, r.risk, { brake: r.brake }) }));
  const weeks = Math.max(1, (m15.at(-1).time - from) / 604800);
  return {
    kind: 'nci', family: bfx ? 'bravefx' : 'nci', aggrName, strategy: { id: base.id, name: base.name }, from, to: m15.at(-1).time, weeks: A.round(weeks, 1),
    h1: pick(normal), m15: pick(aggr), growth: rows,
    labels: [base.id === 'nci' ? "Your coach's NCI (normal)" : base.name.split(':')[0].split(' (')[0] + ' (normal)', aggrName],
    note: (aggrSt.id === 'cnii' ? 'CNII was tuned on the older ~65% of these weeks, so its numbers here look better than reality: judge it by the "unseen recent weeks" line in the CNII card above. ' : '')
      + (aggr.stats.closed < 20 ? 'Fewer than 20 aggressive trades: this comparison has very low confidence.' : 'A few weeks of data only: low confidence.'),
  };
}

function compare(ctx, strategy) {
  const { daily, h4, h1, m15 } = ctx;
  if (!m15 || m15.length < 600) return null;
  if (strategy && (strategy.type === 'nci' || strategy.type === 'bravefx')) return compareNci(ctx, strategy);
  const st = strategy && (strategy.type || 'pullback') === 'pullback' ? strategy : STRATEGIES[0];
  const spread = Number(process.env.SPREAD_COST || 0.35);
  const manage = { ...st.manage, spread };
  const k0 = 200;
  const from = m15[k0].time;
  const h1Start = Math.max(260, h1.findIndex((b) => b.time >= from));
  const normal = B.run({ daily, h4, h1, startIndex: h1Start, endIndex: h1.length - 1, signalFn: evaluator(st, ctx), manage, maxPerDay: 2, stopAfterLosses: 2 });
  const aggr = B.run({ daily, h4, h1, bars: m15, startIndex: k0, endIndex: m15.length - 1, signalFn: (k) => evalM15(ctx, k, st.rules), manage, maxBars: 288, maxPerDay: 3, stopAfterLosses: 2 });
  const pick = (r) => ({ ...r.stats, recent: r.trades.slice(-6).reverse() });
  const rows = [
    { id: 'normal', label: 'Normal: H1 entries, 1% risk, max 2 trades/day', entries: 'H1', risk: 1, brake: false, trades: normal.trades },
    { id: 'aggr3', label: 'Aggressive: M15 entries, 3% risk, max 3 trades/day, brakes on', entries: 'M15', risk: 3, brake: true, trades: aggr.trades },
    { id: 'aggr5', label: 'Aggressive: M15 entries, 5% risk, max 3 trades/day, brakes on', entries: 'M15', risk: 5, brake: true, trades: aggr.trades },
    { id: 'aggr5nb', label: 'For comparison: M15 entries at 5% with NO drawdown brake', entries: 'M15', risk: 5, brake: false, trades: aggr.trades },
  ].map((r) => ({ id: r.id, label: r.label, entries: r.entries, risk: r.risk, brake: r.brake, ...growth(r.trades, r.risk, { brake: r.brake }) }));
  const weeks = Math.max(1, (m15.at(-1).time - from) / 604800);
  return {
    strategy: { id: st.id, name: st.name }, from, to: m15.at(-1).time, weeks: A.round(weeks, 1),
    h1: pick(normal), m15: pick(aggr), growth: rows,
    note: aggr.stats.closed < 20 ? 'Fewer than 20 M15 trades: this comparison has very low confidence.' : 'A few weeks of data only: low confidence.',
  };
}

function run(ctx, { active } = {}) {
  const { daily, h4, h1 } = ctx;
  const spread = Number(process.env.SPREAD_COST || 0.35);
  const start = 260;
  const split = Math.floor(start + (h1.length - 1 - start) * 0.65);
  const results = STRATEGIES.filter((st) => st.base !== '15min' || (ctx.m15 && ctx.m15.length > 600)).map((st) => {
    const fn = evaluator(st, ctx);
    const manage = { ...st.manage, spread };
    // M15-based strategies walk M15 candles (the free data has about 2 months of them).
    const m15 = st.base === '15min';
    const bars = m15 ? ctx.m15 : h1;
    const s0 = m15 ? 200 : start;
    const sp = m15 ? Math.floor(s0 + (bars.length - 1 - s0) * 0.65) : split;
    const opt = m15 ? { bars, maxBars: 288 } : {};
    if (st.aggressive) { opt.maxPerDay = 3; opt.stopAfterLosses = 2; }
    const train = B.run({ daily, h4, h1, ...opt, startIndex: s0, endIndex: sp, signalFn: fn, manage });
    const test = B.run({ daily, h4, h1, ...opt, startIndex: sp, endIndex: bars.length - 1, signalFn: fn, manage });
    const weeks = Math.max(1, (bars.at(-1).time - bars[s0].time) / 604800);
    let eq = 0;
    const curve = [...train.trades, ...test.trades].filter((t) => t.result !== 'open').map((t) => ({ time: t.time, value: A.round((eq += t.r), 2) }));
    const total = train.stats.closed + test.stats.closed;
    const confidence = total >= 50 ? 'medium' : total >= 20 ? 'low' : 'very low';
    const heldUp = train.stats.totalR > 0 && test.stats.totalR > 0;
    const verdict = !test.stats.closed ? 'No trades on the unseen months'
      : heldUp ? 'Made money on both the training and the unseen months'
      : train.stats.totalR > 0 ? 'Worked on training data but failed on unseen months (likely luck)'
      : test.stats.totalR > 0 ? 'Lost on training data, won on unseen months (unreliable)'
      : 'Lost money on both';
    return {
      id: st.id, name: st.name, short: st.short, tuned: !!st.tuned, type: st.type || 'pullback', base: st.base || '1h', weeks: A.round(weeks, 1),
      train: { ...train.stats, from: train.from, to: train.to }, test: { ...test.stats, from: test.from, to: test.to },
      totalR: A.round(train.stats.totalR + test.stats.totalR, 2), trades: total, confidence, heldUp, verdict, curve,
      recentTrades: test.trades.slice(-8).reverse(),
    };
  });
  const eligible = results.filter((r) => r.heldUp && r.test.closed >= 3).sort((a, b) => b.test.totalR - a.test.totalR || b.totalR - a.totalR);
  return {
    ranAt: Math.floor(Date.now() / 1000), spread,
    period: { from: h1[start].time, split: h1[split].time, to: h1.at(-1).time },
    results: results.sort((a, b) => b.test.totalR - a.test.totalR),
    recommended: eligible[0] ? eligible[0].id : null,
    compare: compare(ctx, byId(active || 'gtp')),
  };
}

module.exports = { STRATEGIES, byId, timeframes, evaluator, run, compare, growth };
