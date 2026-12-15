// Technical analysis helpers for the coach.
// Every function takes an array of candles: { time (unix seconds), open, high, low, close }.

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

// Exponential moving average. Formula: EMA_t = close_t * k + EMA_(t-1) * (1 - k), k = 2 / (period + 1)
function ema(candles, period) {
  const k = 2 / (period + 1);
  const out = [];
  let prev = null;
  candles.forEach((c, i) => {
    if (i < period - 1) return;
    if (prev === null) {
      const seed = candles.slice(0, period).reduce((s, x) => s + x.close, 0) / period;
      prev = seed;
    } else {
      prev = c.close * k + prev * (1 - k);
    }
    out.push({ time: c.time, value: round(prev) });
  });
  return out;
}

// Average True Range (Wilder). TR = max(high - low, |high - prevClose|, |low - prevClose|)
// ATR_t = (ATR_(t-1) * (n - 1) + TR_t) / n
function atr(candles, period = 14) {
  if (candles.length < period + 1) return null;
  const trs = candles.slice(1).map((c, i) => {
    const pc = candles[i].close;
    return Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc));
  });
  let value = trs.slice(0, period).reduce((s, x) => s + x, 0) / period;
  for (let i = period; i < trs.length; i++) value = (value * (period - 1) + trs[i]) / period;
  return round(value);
}

// Swing points (fractals): a swing high is a high with `depth` lower highs on each side.
function swings(candles, depth = 3) {
  const pts = [];
  for (let i = depth; i < candles.length - depth; i++) {
    const c = candles[i];
    let isHigh = true;
    let isLow = true;
    for (let j = 1; j <= depth; j++) {
      if (candles[i - j].high >= c.high || candles[i + j].high > c.high) isHigh = false;
      if (candles[i - j].low <= c.low || candles[i + j].low < c.low) isLow = false;
    }
    if (isHigh) pts.push({ type: 'high', price: c.high, time: c.time, index: i });
    if (isLow) pts.push({ type: 'low', price: c.low, time: c.time, index: i });
  }
  return pts;
}

// Market structure: label every swing high HH/LH and every swing low HL/LL versus the previous one.
function marketStructure(candles, depth = 3) {
  const pts = swings(candles, depth);
  let lastHigh = null;
  let lastLow = null;
  const labelled = pts.map((p) => {
    let label;
    if (p.type === 'high') {
      label = lastHigh === null ? 'H' : p.price > lastHigh.price ? 'HH' : 'LH';
      lastHigh = p;
    } else {
      label = lastLow === null ? 'L' : p.price > lastLow.price ? 'HL' : 'LL';
      lastLow = p;
    }
    return { ...p, label };
  });
  const recentHighs = labelled.filter((p) => p.type === 'high').slice(-2);
  const recentLows = labelled.filter((p) => p.type === 'low').slice(-2);
  const hi = recentHighs.at(-1)?.label;
  const lo = recentLows.at(-1)?.label;
  let bias = 'ranging';
  if (hi === 'HH' && lo === 'HL') bias = 'bullish';
  else if (hi === 'LH' && lo === 'LL') bias = 'bearish';
  else if (hi === 'HH' || lo === 'HL') bias = 'leaning bullish';
  else if (hi === 'LH' || lo === 'LL') bias = 'leaning bearish';

  // Break of structure: last close beyond the most recent swing high/low.
  const last = candles.at(-1);
  let bos = null;
  if (recentHighs.length && last.close > recentHighs.at(-1).price) bos = { dir: 'up', level: recentHighs.at(-1).price };
  if (recentLows.length && last.close < recentLows.at(-1).price) bos = { dir: 'down', level: recentLows.at(-1).price };
  return { points: labelled, bias, lastHigh: recentHighs.at(-1) || null, lastLow: recentLows.at(-1) || null, bos };
}

// Support and resistance: cluster swing points that sit within `tolerance` of each other.
// More touches = stronger level. Levels below price are support, above are resistance.
function supportResistance(candles, { depth = 3, maxLevels = 6 } = {}) {
  const a = atr(candles) || (candles.at(-1).close * 0.002);
  const tolerance = a * 0.6;
  const pts = swings(candles, depth);
  const clusters = [];
  pts.forEach((p) => {
    const c = clusters.find((cl) => Math.abs(cl.price - p.price) <= tolerance);
    if (c) {
      c.prices.push(p.price);
      c.price = c.prices.reduce((s, x) => s + x, 0) / c.prices.length;
      c.touches += 1;
      c.lastTime = Math.max(c.lastTime, p.time);
    } else {
      clusters.push({ price: p.price, prices: [p.price], touches: 1, lastTime: p.time });
    }
  });
  const price = candles.at(-1).close;
  const scored = clusters
    .map((c) => ({
      price: round(c.price),
      touches: c.touches,
      distance: round(Math.abs(c.price - price)),
      kind: c.price < price ? 'support' : 'resistance',
      // Score: touches matter most, recency and closeness to price help.
      score: c.touches * 2 + (c.lastTime / candles.at(-1).time) - Math.abs(c.price - price) / (a * 10),
    }))
    .sort((x, y) => y.score - x.score)
    .slice(0, maxLevels)
    .sort((x, y) => y.price - x.price);
  return { levels: scored, tolerance: round(tolerance) };
}

// Classic floor pivots from the previous completed day.
// P = (H + L + C) / 3, R1 = 2P - L, S1 = 2P - H, R2 = P + (H - L), S2 = P - (H - L), R3 = H + 2(P - L), S3 = L - 2(H - P)
function pivots(dailyCandles) {
  const prev = dailyCandles.at(-2) || dailyCandles.at(-1);
  if (!prev) return null;
  const { high: H, low: L, close: C } = prev;
  const P = (H + L + C) / 3;
  return {
    from: prev.time,
    H: round(H), L: round(L), C: round(C),
    P: round(P),
    R1: round(2 * P - L), S1: round(2 * P - H),
    R2: round(P + (H - L)), S2: round(P - (H - L)),
    R3: round(H + 2 * (P - L)), S3: round(L - 2 * (H - P)),
  };
}

// Fibonacci retracement of the latest impulse leg (between the last swing high and last swing low).
function fibonacci(structure) {
  const { lastHigh, lastLow } = structure;
  if (!lastHigh || !lastLow) return null;
  const up = lastLow.time < lastHigh.time; // low came first: leg up, retracements are below the high
  const hi = lastHigh.price;
  const lo = lastLow.price;
  const range = hi - lo;
  const ratios = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  const levels = ratios.map((r) => ({
    ratio: r,
    price: round(up ? hi - range * r : lo + range * r),
  }));
  return { direction: up ? 'up' : 'down', high: round(hi), low: round(lo), range: round(range), levels };
}

// Trend from EMAs and structure, used for higher-timeframe bias.
function trend(candles) {
  const e50 = ema(candles, 50).at(-1)?.value;
  const e200 = ema(candles, Math.min(200, Math.max(20, candles.length - 1))).at(-1)?.value;
  const price = candles.at(-1).close;
  const st = marketStructure(candles, 3);
  let score = 0;
  if (e50 && price > e50) score += 1; else if (e50) score -= 1;
  if (e50 && e200 && e50 > e200) score += 1; else if (e50 && e200) score -= 1;
  if (st.bias.includes('bullish')) score += st.bias === 'bullish' ? 2 : 1;
  if (st.bias.includes('bearish')) score -= st.bias === 'bearish' ? 2 : 1;
  const direction = score >= 2 ? 'up' : score <= -2 ? 'down' : 'sideways';
  return { direction, score, ema50: e50, ema200: e200, price, structure: st.bias };
}

module.exports = { ema, atr, swings, marketStructure, supportResistance, pivots, fibonacci, trend, round };
