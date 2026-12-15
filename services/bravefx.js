// BraveFx Academy method, coded from the course PDFs (trend lines, channels, support & resistance,
// market structure, chart patterns, Japanese candlestick reversals, aggressive vs conservative entries,
// multiple time frames, trading plan: 3+ reasons per trade).
//
// Everything here is causal: at candle i it only uses swing points already CONFIRMED by candle i
// (a swing needs `depth` candles on its right), so the backtest does not peek at the future.
//
// Setups (rules.setups):
//   tl       trend-line bounce: line through 2+ higher lows (uptrend) / lower highs (downtrend), treated as a zone,
//            entry on a reversal candle when price comes back to it (3rd+ touch). TP at the last swing high/low.
//   channel  same line + a parallel line through the highs: buy at channel support, take profit at channel resistance.
//   brt      support/resistance (3+ touches) broken in the trend direction, retested, then a reversal candle
//            (the "conservative trader").
//   brk      the first strong close through that level, no retest (the "aggressive trader").
//   pattern  continuation chart patterns after a strong move (flag pole): flag, pennant / symmetrical triangle,
//            ascending / descending triangle, falling / rising wedge, rectangle. Entry on a clear breakout close.
// Trend filter (market structure + multiple time frames): the higher time frame (H4 for H1 entries, H1 for M15)
// makes HH+HL (or LH+LL) and price is on the right side of its 50 EMA; the entry time frame is not against it.
const A = require('./analysis');

const SECS = { '15min': 900, '1h': 3600, '4h': 14400 };
const cache = new WeakMap();

function prep(bars, depth = 3) {
  let c = cache.get(bars);
  if (c && c.depth === depth) return c;
  const n = bars.length;
  // ATR (Wilder, 14) and EMA 50 per candle.
  const atr = new Array(n).fill(null);
  let a = null;
  for (let i = 1; i < n; i++) {
    const b = bars[i], pc = bars[i - 1].close;
    const tr = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
    a = a === null ? tr : (a * 13 + tr) / 14;
    atr[i] = a;
  }
  const ema = new Array(n).fill(null);
  let e = null;
  const k = 2 / 51;
  for (let i = 0; i < n; i++) { e = e === null ? bars[i].close : bars[i].close * k + e * (1 - k); if (i >= 49) ema[i] = e; }
  // Swing points, each with the index of the candle that confirms it.
  const sw = [];
  for (let j = depth; j < n - depth; j++) {
    let hi = true, lo = true;
    for (let d = 1; d <= depth; d++) {
      if (!(bars[j].high > bars[j + d].high && bars[j].high >= bars[j - d].high)) hi = false;
      if (!(bars[j].low < bars[j + d].low && bars[j].low <= bars[j - d].low)) lo = false;
    }
    if (hi) sw.push({ j, type: 'high', price: bars[j].high, time: bars[j].time, conf: j + depth });
    if (lo) sw.push({ j, type: 'low', price: bars[j].low, time: bars[j].time, conf: j + depth });
  }
  c = { depth, atr, ema, sw, memo: new Map() };
  cache.set(bars, c);
  return c;
}

// Swings confirmed at or before candle i (sw is sorted by j, conf = j + depth, so also by conf).
function known(P, i) {
  let lo = 0, hi = P.sw.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (P.sw[m].conf <= i) lo = m + 1; else hi = m; }
  return P.sw.slice(0, lo);
}

// Market structure at candle i: HH+HL = up, LH+LL = down, otherwise range.
function structure(bars, i, depth = 3) {
  const P = prep(bars, depth);
  const s = known(P, i);
  const H = s.filter((x) => x.type === 'high').slice(-2), L = s.filter((x) => x.type === 'low').slice(-2);
  if (H.length < 2 || L.length < 2) return { trend: 'range', points: [] };
  const hh = H[1].price > H[0].price, hl = L[1].price > L[0].price;
  const trend = hh && hl ? 'up' : !hh && !hl ? 'down' : 'range';
  return { trend, lastHigh: H[1], prevHigh: H[0], lastLow: L[1], prevLow: L[0] };
}

// Labels HH / HL / LH / LL for the last swing points (chart marks).
function labels(bars, i, count = 14) {
  const P = prep(bars);
  const s = known(P, i);
  const out = [];
  let ph = null, pl = null;
  s.forEach((x) => {
    if (x.type === 'high') { if (ph) out.push({ ...x, label: x.price > ph.price ? 'HH' : 'LH' }); ph = x; }
    else { if (pl) out.push({ ...x, label: x.price > pl.price ? 'HL' : 'LL' }); pl = x; }
  });
  return out.slice(-count);
}

// Trend line for direction d at candle i: through 2+ swing lows (up) / highs (down), never closed through,
// with as many touches as possible ("modify to get as many touches as possible").
function trendline(bars, i, d, R = {}) {
  const P = prep(bars);
  const key = `tl:${i}:${d}:${R.tlWindow || 160}`;
  if (P.memo.has(key)) return P.memo.get(key);
  const atr = P.atr[i] || 1, tol = 0.35 * atr, win = R.tlWindow || 160;
  const type = d === 'up' ? 'low' : 'high';
  const pts = known(P, i).filter((x) => x.type === type && x.j >= i - win).slice(-8);
  let best = null;
  for (let a = 0; a < pts.length; a++) {
    for (let b = a + 1; b < pts.length; b++) {
      const A0 = pts[a], B0 = pts[b];
      if (B0.j - A0.j < 5) continue;
      if (d === 'up' ? B0.price <= A0.price : B0.price >= A0.price) continue;
      const slope = (B0.price - A0.price) / (B0.j - A0.j);
      if (Math.abs(slope) > 0.6 * atr) continue; // too steep to be a real trend line
      const L = (x) => A0.price + slope * (x - A0.j);
      let ok = true;
      for (let x = A0.j; x < i; x++) {
        const c = bars[x].close;
        if (d === 'up' ? c < L(x) - 0.25 * (P.atr[x] || atr) : c > L(x) + 0.25 * (P.atr[x] || atr)) { ok = false; break; }
      }
      if (!ok) continue;
      const touches = pts.filter((p) => p.j >= A0.j && Math.abs(p.price - L(p.j)) <= tol).length;
      if (!best || touches > best.touches || (touches === best.touches && B0.j > best.b.j)) best = { a: A0, b: B0, slope, touches, d };
    }
  }
  if (best) {
    const L = (x) => best.a.price + best.slope * (x - best.a.j);
    best.at = (x) => L(x);
    best.value = L(i);
    // Channel: parallel line through the furthest high (up) / low (down) since the line started.
    let w = 0, wj = best.a.j;
    for (let x = best.a.j; x <= i; x++) {
      const dist = d === 'up' ? bars[x].high - L(x) : L(x) - bars[x].low;
      if (dist > w) { w = dist; wj = x; }
    }
    const opp = known(P, i).filter((p) => p.type !== type && p.j >= best.a.j && Math.abs((d === 'up' ? p.price - L(p.j) : L(p.j) - p.price) - w) <= tol);
    best.channel = { width: w, touches: opp.length, wj, value: d === 'up' ? best.value + w : best.value - w };
  }
  P.memo.set(key, best);
  return best;
}

// Horizontal support / resistance zones from confirmed swing points ("at least 3 tops / 3 bottoms").
function levels(bars, i, R = {}) {
  const P = prep(bars);
  const key = `lv:${i}:${R.srWindow || 300}`;
  if (P.memo.has(key)) return P.memo.get(key);
  const atr = P.atr[i] || 1, win = R.srWindow || 300;
  const pts = known(P, i).filter((p) => p.j >= i - win).sort((a, b) => a.price - b.price);
  const out = [];
  let grp = [];
  const flush = () => {
    if (!grp.length) return;
    const price = grp.reduce((s, p) => s + p.price, 0) / grp.length;
    out.push({ price, touches: grp.length, first: Math.min(...grp.map((p) => p.j)), last: Math.max(...grp.map((p) => p.j)), time: bars[Math.min(...grp.map((p) => p.j))].time });
    grp = [];
  };
  pts.forEach((p) => { if (grp.length && p.price - grp[0].price > 0.6 * atr) flush(); grp.push(p); });
  flush();
  P.memo.set(key, out);
  return out;
}

// Japanese candlestick reversal patterns from the course (bullish for d = 'up', bearish for 'down').
function reversal(bars, i, d, atr) {
  if (i < 3) return null;
  const b = bars[i], p = bars[i - 1], q = bars[i - 2];
  const body = (x) => Math.abs(x.close - x.open), rng = (x) => x.high - x.low || 1e-9;
  const upW = (x) => x.high - Math.max(x.open, x.close), loW = (x) => Math.min(x.open, x.close) - x.low;
  const green = (x) => x.close > x.open, red = (x) => x.close < x.open;
  const big = rng(b) >= 0.5 * atr;
  if (d === 'up') {
    if (big && loW(b) >= 2 * body(b) && upW(b) <= Math.max(body(b), 0.15 * rng(b))) return 'Hammer';
    if (green(b) && red(p) && b.close >= p.open && b.open <= p.close && body(b) > body(p) && body(b) >= 0.3 * atr) return 'Bullish engulfing';
    if (red(p) && green(b) && Math.abs(b.low - p.low) <= 0.1 * atr && body(b) >= 0.25 * atr) return 'Tweezer bottoms';
    if (red(q) && body(q) >= 0.5 * atr && green(p) && Math.max(p.open, p.close) <= q.open && Math.min(p.open, p.close) >= q.close && green(b) && b.close > q.open) return 'Three inside up';
    if ([q, p, b].every((x) => green(x) && body(x) >= 0.5 * rng(x) && body(x) >= 0.3 * atr) && b.close > p.close && p.close > q.close) return 'Three white soldiers';
    if (big && green(b) && upW(b) >= 2 * body(b) && loW(b) <= 0.15 * rng(b) && red(p)) return 'Inverted hammer';
  } else {
    if (big && upW(b) >= 2 * body(b) && loW(b) <= Math.max(body(b), 0.15 * rng(b))) return 'Shooting star';
    if (red(b) && green(p) && b.close <= p.open && b.open >= p.close && body(b) > body(p) && body(b) >= 0.3 * atr) return 'Bearish engulfing';
    if (green(p) && red(b) && Math.abs(b.high - p.high) <= 0.1 * atr && body(b) >= 0.25 * atr) return 'Tweezer tops';
    if (green(q) && body(q) >= 0.5 * atr && red(p) && Math.max(p.open, p.close) <= q.close && Math.min(p.open, p.close) >= q.open && red(b) && b.close < q.open) return 'Three inside down';
    if ([q, p, b].every((x) => red(x) && body(x) >= 0.5 * rng(x) && body(x) >= 0.3 * atr) && b.close < p.close && p.close < q.close) return 'Three black crows';
    if (big && red(b) && loW(b) >= 2 * body(b) && upW(b) <= 0.15 * rng(b) && green(p)) return 'Hanging man';
  }
  return null;
}

// Least-squares line through values v[0..n-1]: returns slope and value at index x.
function fit(v) {
  const n = v.length, mx = (n - 1) / 2, my = v.reduce((s, x) => s + x, 0) / n;
  let num = 0, den = 0;
  v.forEach((y, x) => { num += (x - mx) * (y - my); den += (x - mx) ** 2; });
  const slope = den ? num / den : 0;
  return { slope, at: (x) => my + slope * (x - mx) };
}

// Continuation chart pattern breaking out at candle i in direction d (after a flag pole).
function pattern(bars, i, d, R = {}) {
  const P = prep(bars);
  const key = `pt:${i}:${d}`;
  if (P.memo.has(key)) return P.memo.get(key);
  const atr = P.atr[i] || 1, up = d === 'up';
  let res = null;
  for (let w = 30; w >= 8 && !res; w -= 2) {
    const s = i - w; // first candle of the consolidation
    if (s < 15) break;
    const win = bars.slice(s, i);
    const hi = Math.max(...win.map((x) => x.high)), lo = Math.min(...win.map((x) => x.low));
    // Flag pole: a strong move into the consolidation within 12 candles.
    const pre = bars.slice(s - 12, s + 1);
    const pole = up ? bars[s].close - Math.min(...pre.map((x) => x.low)) : Math.max(...pre.map((x) => x.high)) - bars[s].close;
    if (pole < (R.poleAtr || 2.5) * atr) continue;
    if (hi - lo > 0.75 * pole || hi - lo < 0.8 * atr) continue;
    if (up ? lo < bars[s].close - 0.6 * pole : hi > bars[s].close + 0.6 * pole) continue; // retraced too much
    const fh = fit(win.map((x) => x.high)), fl = fit(win.map((x) => x.low));
    const sh = fh.slope / atr, sl = fl.slope / atr, flat = 0.03;
    const upperAt = (x) => fh.at(x - s), lowerAt = (x) => fl.at(x - s);
    const b = bars[i], pv = bars[i - 1];
    const rng = b.high - b.low || 1e-9, body = Math.abs(b.close - b.open);
    const strong = body >= 0.5 * rng && (up ? b.close > b.open : b.close < b.open);
    const edgeNow = up ? Math.max(upperAt(i), ...win.slice(-3).map((x) => x.high)) : Math.min(lowerAt(i), ...win.slice(-3).map((x) => x.low));
    const broke = up ? b.close > edgeNow + 0.1 * atr && pv.close <= Math.max(upperAt(i - 1), hi) + 0.1 * atr
      : b.close < edgeNow - 0.1 * atr && pv.close >= Math.min(lowerAt(i - 1), lo) - 0.1 * atr;
    if (!broke || !strong) continue;
    let name = null;
    const F = (x) => Math.abs(x) < flat;
    if (up) {
      if (F(sh) && F(sl)) name = 'Bullish rectangle';
      else if (sh < -flat && sl < -flat) name = sh < sl - flat ? 'Falling wedge' : 'Bull flag';
      else if (F(sh) && sl > flat) name = 'Ascending triangle';
      else if (sh < -flat && sl > flat) name = 'Pennant / symmetrical triangle';
      else if (sh < -flat && F(sl)) name = 'Descending triangle (broke up)';
    } else {
      if (F(sh) && F(sl)) name = 'Bearish rectangle';
      else if (sh > flat && sl > flat) name = sl > sh + flat ? 'Rising wedge' : 'Bear flag';
      else if (sh < -flat && F(sl)) name = 'Descending triangle';
      else if (sh < -flat && sl > flat) name = 'Pennant / symmetrical triangle';
      else if (F(sh) && sl > flat) name = 'Ascending triangle (broke down)';
    }
    if (!name) continue;
    res = { name, s, e: i - 1, hi, lo, pole, upper: [upperAt(s), upperAt(i - 1)], lower: [lowerAt(s), lowerAt(i - 1)], time1: bars[s].time, time2: bars[i - 1].time };
  }
  P.memo.set(key, res);
  return res;
}

function lastClosed(bars, t, secs) {
  let lo = 0, hi = bars.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (bars[m].time + secs <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans;
}

// Short chart codes for candle and pattern names.
const CODES = { 'Hammer': 'HAM', 'Bullish engulfing': 'ENG↑', 'Tweezer bottoms': 'TWZ↑', 'Three inside up': '3IN↑', 'Three white soldiers': '3WS', 'Inverted hammer': 'IHAM',
  'Shooting star': 'STAR', 'Bearish engulfing': 'ENG↓', 'Tweezer tops': 'TWZ↓', 'Three inside down': '3IN↓', 'Three black crows': '3BC', 'Hanging man': 'HANG',
  'Bullish rectangle': 'RECT↑', 'Bearish rectangle': 'RECT↓', 'Falling wedge': 'WEDGE↑', 'Rising wedge': 'WEDGE↓', 'Bull flag': 'FLAG↑', 'Bear flag': 'FLAG↓',
  'Ascending triangle': 'TRI↑', 'Descending triangle': 'TRI↓', 'Pennant / symmetrical triangle': 'PENN', 'Descending triangle (broke up)': 'TRI↑', 'Ascending triangle (broke down)': 'TRI↓' };
const NAMES = { tl: 'Trend-line bounce', channel: 'Channel support/resistance bounce', brt: 'Break & retest of S/R (conservative)', brk: 'S/R breakout, no retest (aggressive)', pattern: 'Chart-pattern breakout' };

function evaluate(ctx, i, rules = {}) {
  const S = require('./strategy');
  const R = { base: '1h', setups: ['tl'], rrMin: 2, tp: 'level', minTouches: 2, minSr: 3, maxStopAtr: 3, ...rules };
  const bars = R.base === '15min' ? ctx.m15 : ctx.h1;
  const htfBars = R.base === '15min' ? ctx.h1 : ctx.h4;
  if (!bars || !htfBars || i < 150) return null;
  const secs = SECS[R.base], htfSecs = SECS[R.base === '15min' ? '1h' : '4h'];
  const tfName = R.base === '15min' ? 'M15' : 'H1', htfName = R.base === '15min' ? 'H1' : 'H4';
  const P = prep(bars);
  const b = bars[i], atr = P.atr[i] || 1, tClose = b.time + secs;
  const hi = lastClosed(htfBars, tClose, htfSecs);
  if (hi < 60) return null;
  const HP = prep(htfBars);
  const hs = structure(htfBars, hi), bs = structure(bars, i);
  const hEma = HP.ema[hi], hClose = htfBars[hi].close;
  const emaOk = hEma === null ? true : hs.trend === 'up' ? hClose > hEma : hs.trend === 'down' ? hClose < hEma : false;
  const dir = hs.trend === 'up' || hs.trend === 'down' ? hs.trend : null;
  const up = dir === 'up';
  const zones = [];
  let setup = null;
  const lv = levels(bars, i, R).filter((l) => l.touches >= R.minSr);

  if (dir) {
    const tl = (R.setups.includes('tl') || R.setups.includes('channel')) ? trendline(bars, i, dir, R) : null;
    if (tl && tl.touches >= R.minTouches) {
      const L = tl.value, band = 0.35 * atr;
      zones.push({ id: 'tl', name: `${up ? 'Up' : 'Down'} trend line (${tl.touches} touches)${R.setups.includes('channel') && tl.channel && tl.channel.width >= 2 * atr ? `, channel other side ${A.round(tl.channel.value)}` : ''}`, low: L - band, high: L + band });
      const touched = [i, i - 1].some((x) => (up ? bars[x].low <= tl.at(x) + band : bars[x].high >= tl.at(x) - band));
      const held = up ? b.close > L : b.close < L;
      const cand = reversal(bars, i, dir, atr);
      const ch = tl.channel;
      const chOk = ch && ch.touches >= 1 && ch.width >= 2 * atr;
      if (touched && held && cand) {
        const pick = R.setups.includes('channel') && chOk ? 'channel' : R.setups.includes('tl') ? 'tl' : null;
        if (pick) {
          const ext = up ? Math.min(b.low, bars[i - 1].low, L - band) : Math.max(b.high, bars[i - 1].high, L + band);
          setup = { id: pick, name: pick === 'channel' ? `Channel bounce (${tl.touches} touches)` : `Trend-line bounce (${tl.touches}${tl.touches === 2 ? 'nd' : tl.touches === 3 ? 'rd' : 'th'} touch + this one)`, trigger: cand, stopRaw: up ? ext - 0.1 * atr : ext + 0.1 * atr, tp: pick === 'channel' ? ch.value - (up ? 0.1 : -0.1) * atr : null, line: tl };
        }
      }
    }
    // Support / resistance in the trend direction: break & retest (conservative) or breakout (aggressive).
    if (!setup && (R.setups.includes('brt') || R.setups.includes('brk'))) {
      const band = 0.3 * atr;
      for (const l of lv) {
        if (l.last >= i - 3) continue;
        if (R.setups.includes('brk')) {
          const first = up ? b.close > l.price + band && bars[i - 1].close <= l.price + band : b.close < l.price - band && bars[i - 1].close >= l.price - band;
          const rng = b.high - b.low || 1e-9, strong = Math.abs(b.close - b.open) >= 0.5 * rng && (up ? b.close > b.open : b.close < b.open);
          const fromSide = up ? bars[i - 3].close < l.price : bars[i - 3].close > l.price;
          if (first && strong && fromSide) {
            setup = { id: 'brk', name: `Breakout of ${up ? 'resistance' : 'support'} ${A.round(l.price)} (${l.touches} touches)`, trigger: `Strong ${up ? 'bullish' : 'bearish'} breakout close`, stopRaw: up ? Math.min(b.low, l.price - band) - 0.1 * atr : Math.max(b.high, l.price + band) + 0.1 * atr, level: l };
            break;
          }
        }
        if (R.setups.includes('brt')) {
          // Broken in the last 30 candles, held since, retested in the last 2 candles, reversal candle now.
          let x = -1;
          for (let k = i - 30; k < i - 1; k++) if (k > 3 && (up ? bars[k].close > l.price + band && bars[k - 1].close <= l.price + band : bars[k].close < l.price - band && bars[k - 1].close >= l.price - band)) x = k;
          if (x < 0) continue;
          let held = true;
          for (let k = x; k <= i; k++) if (up ? bars[k].close < l.price - band : bars[k].close > l.price + band) { held = false; break; }
          const retest = [i, i - 1].some((k) => (up ? bars[k].low <= l.price + band : bars[k].high >= l.price - band));
          const cand = reversal(bars, i, dir, atr);
          zones.push({ id: 'brt', name: `Broken ${up ? 'resistance → support' : 'support → resistance'} (${l.touches} touches)`, low: l.price - band, high: l.price + band });
          if (held && retest && cand) {
            setup = { id: 'brt', name: `Break & retest of ${A.round(l.price)} (${l.touches} touches)`, trigger: cand, stopRaw: up ? Math.min(b.low, bars[i - 1].low, l.price - band) - 0.1 * atr : Math.max(b.high, bars[i - 1].high, l.price + band) + 0.1 * atr, level: l };
            break;
          }
        }
      }
    }
    if (!setup && R.setups.includes('pattern')) {
      const pt = pattern(bars, i, dir, R);
      if (pt) setup = { id: 'pattern', name: pt.name, trigger: `Clear ${up ? 'bullish' : 'bearish'} breakout close`, stopRaw: up ? Math.min(pt.lower[1], ...bars.slice(i - 3, i + 1).map((x) => x.low)) - 0.1 * atr : Math.max(pt.upper[1], ...bars.slice(i - 3, i + 1).map((x) => x.high)) + 0.1 * atr, tp: up ? b.close + pt.pole : b.close - pt.pole, pattern: pt };
    }
    // Nearest S/R in the trend direction, for the "get ready" zones.
    lv.filter((l) => (up ? l.price < b.close : l.price > b.close)).sort((a, c) => Math.abs(a.price - b.close) - Math.abs(c.price - b.close)).slice(0, 2)
      .forEach((l) => zones.push({ id: 'sr', name: `${up ? 'Support' : 'Resistance'} (${l.touches} touches)`, low: l.price - 0.3 * atr, high: l.price + 0.3 * atr }));
  }

  // Plan: entry at the close; stop beyond the line / level / pattern; target = setup target, the last swing
  // high/low or the next level (course: "resistance is a great level to take profit after a buy").
  const entry = b.close;
  const stopRaw = setup ? setup.stopRaw : (up ? entry - 1.5 * atr : entry + 1.5 * atr);
  const stopDist = A.round(Math.max(Math.abs(entry - stopRaw), 0.5 * atr));
  const stop = A.round(up ? entry - stopDist : entry + stopDist);
  let target = setup && setup.tp ? setup.tp : null;
  if (!target) {
    const opp = lv.filter((l) => (up ? l.price > entry + 0.5 * atr : l.price < entry - 0.5 * atr)).sort((a, c) => Math.abs(a.price - entry) - Math.abs(c.price - entry))[0];
    const swing = up ? bs.lastHigh : bs.lastLow;
    const cands = [opp && opp.price, swing && swing.price].filter((x) => x && (up ? x > entry : x < entry));
    target = cands.length ? (up ? Math.min(...cands) : Math.max(...cands)) : null;
  }
  if (R.tp === 'fixed' || !target) target = up ? entry + R.rrMin * stopDist : entry - R.rrMin * stopDist;
  const rr = A.round(Math.abs(target - entry) / stopDist, 2);
  const session = S.sessionInfo(new Date(tClose * 1000));
  const against = dir && bs.trend !== 'range' && bs.trend !== dir;

  const checks = [
    { id: 'htf', label: `${htfName} market structure ${up ? 'bullish (HH + HL)' : dir ? 'bearish (LH + LL)' : 'trending'} and price on that side of the ${htfName} 50 EMA`, pass: !!dir && emaOk, detail: `${htfName} ${hs.trend}${hEma ? `, close ${A.round(hClose)} vs EMA50 ${A.round(hEma)}` : ''}` },
    { id: 'structure', label: `${tfName} structure not against the ${htfName} trend`, pass: !!dir && !against, detail: `${tfName} ${bs.trend}` },
    { id: 'zone', label: `Setup: ${R.setups.map((x) => NAMES[x]).join(' / ')}`, pass: !!setup, detail: setup ? setup.name : zones.length ? zones.map((z) => `${z.name} ${A.round(Math.min(z.low, z.high))}–${A.round(Math.max(z.low, z.high))}`).join('; ') : 'No line, level or pattern in play' },
    { id: 'trigger', label: 'Confirmation candle (reversal pattern or clear breakout close)', pass: !!setup, detail: setup ? setup.trigger : 'Waiting' },
    { id: 'rr', label: R.tp === 'fixed' ? `Take profit at ${R.rrMin}x the stop` : `Target (${setup && setup.id === 'channel' ? 'channel line' : setup && setup.id === 'pattern' ? 'flag pole projected' : 'next level / last swing'}) gives RR >= ${R.rrMin}`, pass: rr >= R.rrMin - 1e-9, detail: `1:${rr}` },
    { id: 'stop', label: `Stop not wider than ${R.maxStopAtr} ATR`, pass: stopDist <= R.maxStopAtr * atr, detail: `${A.round(stopDist)} (${A.round(stopDist / atr, 1)} ATR)` },
    { id: 'session', label: 'London or New York session (CAT 10:00-23:00, not Friday after 21:00)', pass: session.tradeable, detail: session.name },
  ];
  const passed = checks.filter((c) => c.pass).length;
  const tl = dir && (R.setups.includes('tl') || R.setups.includes('channel')) ? trendline(bars, i, dir, R) : null;
  return {
    price: b.close, atr: A.round(atr), ema50: hEma ? A.round(hEma) : null, bias: dir && emaOk ? dir : null, dir, entryTf: tfName,
    trends: { daily: { direction: hs.trend === 'range' ? 'sideways' : hs.trend }, h4: { direction: bs.trend === 'range' ? 'sideways' : bs.trend } },
    structure: { bias: up ? 'bullish' : dir ? 'bearish' : 'ranging' }, levels: [], entryLevels: [], pivots: null, fib: null,
    nciZones: zones.map((z) => ({ low: A.round(Math.min(z.low, z.high)), high: A.round(Math.max(z.low, z.high)), reasons: [z.name], strength: 2, distance: A.round(Math.max(0, up ? b.close - Math.max(z.low, z.high) : Math.min(z.low, z.high) - b.close)) })),
    confluences: setup ? [setup.name] : [], pattern: { name: setup ? setup.trigger : 'none', dir: setup ? dir : null }, session,
    bfx: { htfTrend: hs.trend, baseTrend: bs.trend, emaOk, setup: setup ? { id: setup.id, name: setup.name, trigger: setup.trigger } : null, trendline: tl ? { touches: tl.touches, a: { time: tl.a.time, price: tl.a.price }, value: A.round(tl.value), channel: tl.channel ? A.round(tl.channel.value) : null } : null },
    plan: { direction: up ? 'BUY' : 'SELL', entry: A.round(entry), stop, target: A.round(target), stopDist, rr },
    checks, passed, total: checks.length,
    verdict: checks.every((c) => c.pass) ? 'VALID BRAVEFX SETUP' : 'NO TRADE: wait',
  };
}

// Drawing data for the chart marks / live chart at the last candle of `bars`.
function overlay(bars, { setups = ['tl', 'channel', 'brt', 'pattern'], count = 200 } = {}) {
  const i = bars.length - 1;
  const P = prep(bars);
  const atr = P.atr[i] || 1;
  const st = structure(bars, i);
  const out = { trend: st.trend, labels: labels(bars, i, 16), lines: [], levels: [], patterns: [], candles: [] };
  for (const d of ['up', 'down']) {
    const tl = trendline(bars, i, d);
    if (!tl || tl.touches < 2) continue;
    out.lines.push({ kind: 'trend', d, t1: tl.a.time, p1: tl.a.price, t2: bars[i].time, p2: tl.value, touches: tl.touches });
    if (tl.channel && tl.channel.touches >= 1 && tl.channel.width >= 2 * atr) out.lines.push({ kind: 'channel', d, t1: tl.a.time, p1: tl.a.price + (d === 'up' ? tl.channel.width : -tl.channel.width), t2: bars[i].time, p2: tl.channel.value });
  }
  // Only the 3 nearest supports and 3 nearest resistances (3+ touches), so the chart stays readable.
  const px = bars[i].close, lv = levels(bars, i).filter((l) => l.touches >= 3);
  const near = (arr) => arr.sort((a, b) => Math.abs(a.price - px) - Math.abs(b.price - px)).slice(0, 3);
  out.levels = [...near(lv.filter((l) => l.price < px)), ...near(lv.filter((l) => l.price >= px))]
    .map((l) => ({ price: l.price, touches: l.touches, time: l.time, kind: l.price < px ? 'support' : 'resistance' }));
  const from = Math.max(150, bars.length - count);
  for (let k = from; k <= i; k++) {
    for (const d of ['up', 'down']) {
      const c = reversal(bars, k, d, P.atr[k] || atr);
      if (c) out.candles.push({ time: bars[k].time, d, name: c, code: CODES[c] || c });
      const pt = setups.includes('pattern') ? pattern(bars, k, d) : null;
      if (pt) out.patterns.push({ d, name: pt.name, code: CODES[pt.name] || pt.name, t1: pt.time1, t2: pt.time2, hi: pt.hi, lo: pt.lo, time: bars[k].time });
    }
  }
  return out;
}

module.exports = { CODES, prep, structure, labels, trendline, levels, reversal, pattern, evaluate, overlay, NAMES };
