// Strategy 2: London breakout of the Asian range.
// The quiet Asian session (01:00-10:00 CAT) builds a range. When London opens, gold often breaks out of it.
// Rule: first H1 close beyond the range (10:00-15:00 CAT), in the direction of the H4 trend, range not too
// small or too big. Stop at the middle of the range (between 1 and 2.5 ATR), target = rrMin x risk.
const A = require('./analysis');
const S = require('./strategy');

const H = 3600, H4 = 14400, DAY = 86400;
const catHour = (t) => (new Date(t * 1000).getUTCHours() + 2) % 24;
const catDay = (t) => Math.floor((t + 7200) / DAY);

function asianRange(h1, i) {
  const day = catDay(h1[i].time);
  const bars = [];
  for (let k = i; k >= Math.max(0, i - 30); k--) {
    if (catDay(h1[k].time) !== day) break;
    const hr = catHour(h1[k].time);
    if (hr >= 1 && hr <= 9) bars.push(h1[k]);
  }
  if (bars.length < 6) return null;
  return { high: Math.max(...bars.map((b) => b.high)), low: Math.min(...bars.map((b) => b.low)) };
}

function evalBreakout({ daily, h4, h1 }, i, rules = {}) {
  const rrMin = rules.rrMin || 2;
  const bar = h1[i];
  const tClose = bar.time + H;
  const hist = h1.slice(Math.max(0, i - 120), i + 1);
  const atr = A.atr(hist, 14);
  const h4c = h4.filter((c) => c.time + H4 <= tClose).slice(-300);
  const d1c = daily.filter((c) => c.time + DAY <= tClose).slice(-300);
  if (h4c.length < 60 || d1c.length < 30 || !atr) return null;
  const h4Trend = A.trend(h4c);
  const dTrend = A.trend(d1c);
  const hr = catHour(bar.time);
  const range = asianRange(h1, i);
  const inWindow = hr >= 9 && hr <= 14; // candle closes 10:00-15:00 CAT
  const size = range ? range.high - range.low : 0;
  let dir = null;
  if (range) {
    if (bar.close > range.high + 0.1 * atr) dir = 'up';
    else if (bar.close < range.low - 0.1 * atr) dir = 'down';
  }
  // first breakout of the day: no earlier London candle closed outside the range
  let first = true;
  if (range && dir) {
    for (let k = i - 1; k >= Math.max(0, i - 6); k--) {
      if (catDay(h1[k].time) !== catDay(bar.time) || catHour(h1[k].time) < 9) break;
      if (h1[k].close > range.high + 0.1 * atr || h1[k].close < range.low - 0.1 * atr) first = false;
    }
  }
  const trendOk = dir && h4Trend.direction !== (dir === 'up' ? 'down' : 'up') && h4Trend.direction !== 'sideways';
  const side = dir || (h4Trend.direction === 'down' ? 'down' : 'up');
  const entry = bar.close;
  const mid = range ? (range.high + range.low) / 2 : entry - atr;
  const stopDist = A.round(Math.min(2.5 * atr, Math.max(1 * atr, Math.abs(entry - mid))));
  const stop = A.round(side === 'up' ? entry - stopDist : entry + stopDist);
  const target = A.round(side === 'up' ? entry + rrMin * stopDist : entry - rrMin * stopDist);
  const session = S.sessionInfo(new Date(tClose * 1000));
  const checks = [
    { id: 'htf', label: 'H4 trend points the breakout way', pass: !!trendOk, detail: `H4 ${h4Trend.direction}, D1 ${dTrend.direction}` },
    { id: 'structure', label: 'Asian range formed (01:00-10:00 CAT)', pass: !!range, detail: range ? `${A.round(range.low)} – ${A.round(range.high)}` : 'Not enough Asian candles yet' },
    { id: 'zone', label: 'Range size is normal (0.8 to 4 × ATR)', pass: !!range && size >= 0.8 * atr && size <= 4 * atr, detail: range ? `$${A.round(size)} = ${A.round(size / atr, 1)} × ATR` : '—' },
    { id: 'trigger', label: 'First H1 close outside the range', pass: !!dir && first, detail: dir ? `${dir === 'up' ? 'Above' : 'Below'} the range${first ? '' : ' (not the first break today)'}` : 'Still inside the range' },
    { id: 'rr', label: `Reward:risk 1:${rrMin}`, pass: true, detail: `1:${rrMin}` },
    { id: 'session', label: 'London morning (candle closes 10:00-15:00 CAT)', pass: inWindow && !session.weekend, detail: session.name },
    { id: 'size', label: 'Size', pass: true, detail: '' },
  ];
  const market = checks.filter((c) => c.id !== 'size');
  const passed = market.filter((c) => c.pass).length;
  return {
    price: entry, atr, ema50: null, bias: h4Trend.direction === 'sideways' ? null : h4Trend.direction, dir: side,
    trends: { daily: dTrend, h4: h4Trend }, structure: {}, levels: [], entryLevels: [], pivots: null, fib: null,
    confluences: range ? [`Asian range ${A.round(range.low)}–${A.round(range.high)}`] : [], pattern: { name: dir ? 'Breakout close' : 'Inside range', dir },
    range,
    plan: { direction: side === 'up' ? 'BUY' : 'SELL', entry: A.round(entry), stop, target, stopDist, rr: rrMin },
    checks, passed, total: market.length,
    verdict: market.every((c) => c.pass) ? 'VALID SETUP: all rules pass' : passed >= market.length - 1 ? 'ALMOST: watch closely, do not enter yet' : 'NO TRADE: wait',
  };
}

module.exports = { evalBreakout, asianRange };
