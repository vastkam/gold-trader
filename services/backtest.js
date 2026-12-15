// Walk forward through past H1 candles and apply the Gold Trend Pullback rules exactly as the live coach does.
// Only data available at that moment is used (higher timeframes are rebuilt from H1 up to that candle),
// so the results are honest. The size rule is left out because it depends on your balance.
const A = require('./analysis');
const S = require('./strategy');

const DAY = 86400;
const H4 = 14400;

function partialBar(bars, start) {
  const xs = bars.filter((b) => b.time >= start);
  if (!xs.length) return null;
  return { time: start, open: xs[0].open, high: Math.max(...xs.map((b) => b.high)), low: Math.min(...xs.map((b) => b.low)), close: xs.at(-1).close };
}

// Walk forward from candle i. manage.breakeven: move stop to entry at +1R. manage.spread: $ cost per trade.
function simulate(h1, i, plan, maxBars = 72, manage = {}) {
  const up = plan.direction === 'BUY';
  const cost = (manage.spread || 0) / plan.stopDist; // spread expressed in R
  let stop = plan.stop;
  let be = false;
  for (let j = i + 1; j < Math.min(h1.length, i + 1 + maxBars); j++) {
    const b = h1[j];
    const hitStop = up ? b.low <= stop : b.high >= stop;
    const hitTarget = up ? b.high >= plan.target : b.low <= plan.target;
    if (hitStop) return be ? { result: 'breakeven', r: A.round(-cost, 2), exitIndex: j, exitTime: b.time, exit: stop } : { result: 'loss', r: A.round(-1 - cost, 2), exitIndex: j, exitTime: b.time, exit: stop };
    if (hitTarget) return { result: 'win', r: A.round(plan.rr - cost, 2), exitIndex: j, exitTime: b.time, exit: plan.target };
    if (manage.breakeven && !be && (up ? b.high - plan.entry : plan.entry - b.low) >= plan.stopDist) { be = true; stop = plan.entry; }
  }
  const j = Math.min(h1.length - 1, i + maxBars);
  if (j === h1.length - 1 && j - i < maxBars) return { result: 'open', r: 0, exitIndex: j, exitTime: h1[j].time, exit: h1[j].close };
  const r = ((up ? 1 : -1) * (h1[j].close - plan.entry)) / plan.stopDist - cost;
  return { result: 'timeout', r: A.round(r, 2), exitIndex: j, exitTime: h1[j].time, exit: h1[j].close };
}

// Evaluate the strategy at H1 candle i using only data known when that candle closed.
function evalAt({ daily, h4, h1 }, i, rules = {}) {
  const bar = h1[i];
  const tClose = bar.time + 3600;
  const dayStart = Math.floor(bar.time / DAY) * DAY;
  const h4Start = Math.floor(bar.time / H4) * H4;
  const upto = h1.slice(Math.max(0, i - 48), i + 1);
  const dPart = partialBar(upto, dayStart);
  const hPart = partialBar(upto, h4Start);
  const dHist = daily.filter((d) => d.time + DAY <= tClose && d.time < dayStart).slice(-300);
  const hHist = h4.filter((d) => d.time + H4 <= tClose && d.time < h4Start).slice(-300);
  if (dHist.length < 60 || hHist.length < 60) return null;
  return S.evaluate({
    daily: dPart ? [...dHist, dPart] : dHist,
    h4: hPart ? [...hHist, hPart] : hHist,
    entry: h1.slice(Math.max(0, i - 300), i + 1),
    at: new Date(tClose * 1000), closedOnly: true, balance: 100000, rules,
  });
}

// bars: the candles walked through (H1 by default, M15 for aggressive entries). maxPerDay / stopAfterLosses: daily rules.
function run({ daily, h4, h1, bars = null, lookbackBars = 900, minPass = null, rules = {}, manage = {}, startIndex = null, endIndex = null, signalFn = null, maxBars = 72, maxPerDay = 2, stopAfterLosses = 2 }) {
  const src = bars || h1;
  const start = startIndex ?? Math.max(260, src.length - lookbackBars);
  const end = endIndex ?? src.length - 1;
  const trades = [];
  const near = [];
  const perDay = {};
  const lossDay = {};
  let i = start;
  while (i < end) {
    const ev = signalFn ? signalFn(i) : evalAt({ daily, h4, h1 }, i, rules);
    if (!ev) { i++; continue; }
    const bar = src[i];
    const dayStart = Math.floor(bar.time / DAY) * DAY;
    const market = ev.checks.filter((c) => c.id !== 'size');
    const passed = market.filter((c) => c.pass).length;
    const dayKey = dayStart;
    const need = minPass ?? market.length;
    if (passed >= need && (perDay[dayKey] || 0) < maxPerDay && (lossDay[dayKey] || 0) < stopAfterLosses) {
      const sim = simulate(src, i, ev.plan, maxBars, manage);
      if (sim.result === 'loss') lossDay[dayKey] = (lossDay[dayKey] || 0) + 1;
      perDay[dayKey] = (perDay[dayKey] || 0) + 1;
      trades.push({
        time: bar.time, index: i, direction: ev.plan.direction, entry: ev.plan.entry, stop: ev.plan.stop, target: ev.plan.target,
        rr: ev.plan.rr, stopDist: ev.plan.stopDist, confluences: ev.confluences, pattern: ev.pattern.name, bias: ev.bias, ...sim,
      });
      i = sim.exitIndex + 1; // one trade at a time
      continue;
    }
    if (passed === need - 1 && near.length < 200) near.push({ time: bar.time, failed: market.find((c) => !c.pass).label });
    i++;
  }
  const closed = trades.filter((t) => t.result !== 'open');
  const wins = closed.filter((t) => t.r > 0.05);
  const totalR = A.round(closed.reduce((s, t) => s + t.r, 0), 2);
  let peak = 0, eq = 0, maxDD = 0, streak = 0, worstStreak = 0;
  closed.forEach((t) => {
    eq += t.r; peak = Math.max(peak, eq); maxDD = Math.max(maxDD, peak - eq);
    streak = t.r < 0 ? streak + 1 : 0; worstStreak = Math.max(worstStreak, streak);
  });
  return {
    from: src[start]?.time, to: src[Math.min(end, src.length - 1)].time, bars: end - start,
    trades, nearMisses: near.length,
    stats: {
      trades: trades.length, closed: closed.length, wins: wins.length, losses: closed.filter((t) => t.r < -0.05).length,
      profitFactor: (() => { const gw = closed.filter((t) => t.r > 0).reduce((a, t) => a + t.r, 0); const gl = -closed.filter((t) => t.r < 0).reduce((a, t) => a + t.r, 0); return gl ? A.round(gw / gl, 2) : gw ? 99 : 0; })(),
      perWeek: A.round(trades.length / Math.max(1, (src[Math.min(end, src.length - 1)].time - src[start].time) / 604800), 2),
      winRate: closed.length ? A.round((wins.length / closed.length) * 100, 1) : 0,
      totalR, avgR: closed.length ? A.round(totalR / closed.length, 2) : 0,
      maxDrawdownR: A.round(maxDD, 2), worstLosingStreak: worstStreak,
    },
  };
}

module.exports = { run, simulate, evalAt };
