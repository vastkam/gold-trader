// NCI market structure (from your coach's course), turned into measurable rules.
//
// Candles:  Maru = body >= 70% of the candle. Special Maru = body >= 50%, long tail, close in the top
//           (or bottom) 10% of the candle. Pinbar = body < 50% and a BIG candle. Doji = a SMALL candle.
//           Normal = everything else.
// Patterns: a valid pullback / breakout needs one of:
//           P1 "two Maru": two Marus the same way, close 2 beyond close 1, sizes within 70% of each other.
//           P2 "big Maru + small candle": a big Maru, then a candle <= 30% of its size that stays on the
//              Maru's side of its 50% level.
//           P3 "price action confirmation": a pattern that failed a condition is still valid if, within the
//              next 4 candles, a Normal or Maru candle closes beyond the pattern's highest high (lowest low).
//           For a BREAKOUT the pattern must also close beyond the line (P2: >30% of the Maru's body beyond).
// Structure: up trend = pulse waves up + valid pullbacks down. The low of the last valid pullback is the
//           KEY LEVEL (KL); the top of the pulse is the RECENT HIGH. A valid breakout of the recent high after
//           a valid pullback moves the KL up. A valid breakout of the KL changes the trend. Mirror for down.
// Ranges:   closes stay inside one big candle (Maru / big Pinbar) for 2-5 candles. No trading inside a range;
//           wait for a valid breakout. A pullback that forms inside a range does not create a new KL.
// Gaps:     skip trading for 4 candles after a gap.
//
// Everything is computed in one pass from left to right, so the value at candle i only uses candles <= i.
const A = require('./analysis');

const CFG = {
  maruBody: 0.7, smaruBody: 0.5, smaruClose: 0.9, pinBody: 0.5,
  bigVsMedian: 1.0, // Pinbar must be at least the median size of the last 20 candles (assumption)
  smallVsMedian: 0.5, // Doji = smaller than half the median size (assumption)
  p1Similar: 0.7, p2Small: 0.3, p2BreakBody: 0.3, confirmWithin: 4,
  rangeMin: 3, rangeMax: 5, rangeAnchorVsMedian: 1.2, rangeExitCloses: 3, gapVsMedian: 0.3, gapSkip: 4,
};

const cache = new WeakMap();

function median(xs) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function classify(bars) {
  const out = [];
  const ranges = bars.map((b) => b.high - b.low);
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const r = ranges[i] || 1e-9;
    const body = Math.abs(b.close - b.open);
    const dir = b.close > b.open ? 'up' : b.close < b.open ? 'down' : null;
    const pos = (b.close - b.low) / r;
    const med = i >= 5 ? median(ranges.slice(Math.max(0, i - 20), i)) : r;
    let type = 'normal';
    if (body / r >= CFG.maruBody) type = 'maru';
    else if (body / r >= CFG.smaruBody && ((dir === 'up' && pos >= CFG.smaruClose) || (dir === 'down' && pos <= 1 - CFG.smaruClose))) type = 'smaru';
    else if (r < CFG.smallVsMedian * med) type = 'doji';
    else if (body / r < CFG.pinBody && r >= CFG.bigVsMedian * med) type = 'pinbar';
    out.push({ type, dir, range: r, body, med });
  }
  return out;
}
const isMaru = (k) => k.type === 'maru' || k.type === 'smaru';

function atrSeries(bars, n = 14) {
  const out = new Array(bars.length).fill(null);
  let a = null;
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i], p = bars[i - 1];
    const tr = Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close));
    a = a === null ? tr : (a * (n - 1) + tr) / n;
    out[i] = a;
  }
  out[0] = out[1];
  return out;
}

// Valid pattern ending at candle i in direction d ('up' | 'down'). Returns { name, start, ext } or null.
function patternAt(bars, K, i, d) {
  if (i < 6) return null;
  const up = d === 'up';
  const beyond = (a, b) => (up ? a > b : a < b);
  const c1 = K[i - 1], c2 = K[i];
  // P1: two Marus.
  if (isMaru(c1) && isMaru(c2) && c1.dir === d && c2.dir === d && beyond(bars[i].close, bars[i - 1].close)
    && Math.min(c1.range, c2.range) / Math.max(c1.range, c2.range) >= CFG.p1Similar) {
    return { name: 'Two Maru (P1)', code: 'P1', start: i - 1, ext: up ? Math.max(bars[i].high, bars[i - 1].high) : Math.min(bars[i].low, bars[i - 1].low) };
  }
  // P2: big Maru + small candle that holds the Maru's 50% level.
  if (isMaru(c1) && c1.dir === d) {
    const prevMarus = [];
    for (let j = i - 2; j >= 0 && prevMarus.length < 5; j--) if (isMaru(K[j])) prevMarus.push(K[j].range);
    const big = prevMarus.length >= 3 && c1.range >= prevMarus.reduce((s, x) => s + x, 0) / prevMarus.length;
    const mid = (bars[i - 1].high + bars[i - 1].low) / 2;
    const holds = up ? bars[i].low > mid : bars[i].high < mid;
    if (big && c2.range <= CFG.p2Small * c1.range && holds) {
      return { name: 'Big Maru + small candle (P2)', code: 'P2', start: i - 1, ext: up ? bars[i - 1].high : bars[i - 1].low };
    }
  }
  // Special cases (course pages "special cases of break out & pullback"; exact drawings were images, so these
  // are our reading). Big = at least 50% of the biggest candle in the 5 candles to the left.
  if (i >= 8 && (c2.type === 'normal' || isMaru(c2)) && c2.dir === d) {
    const leftBig = Math.max(...K.slice(i - 7, i - 2).map((x) => x.range));
    const a = K[i - 2], b2 = K[i - 1];
    const ext2 = up ? Math.max(bars[i - 2].high, bars[i - 1].high) : Math.min(bars[i - 2].low, bars[i - 1].low);
    // SC1: two Marus (any colour, both big enough), the 3rd candle closes beyond their highest high / lowest low.
    if (isMaru(a) && isMaru(b2) && a.range >= 0.5 * leftBig && b2.range >= 0.5 * leftBig && beyond(bars[i].close, ext2)) {
      return { name: 'Special case: two Marus + close beyond (SC1)', code: 'SC1', start: i - 2, ext: up ? Math.max(ext2, bars[i].high) : Math.min(ext2, bars[i].low) };
    }
    // SC2: two normal candles (each >= 50% of the biggest of the last 5 Marus), then a big Maru closing beyond both.
    const prevMarus = [];
    for (let j = i - 3; j >= 0 && prevMarus.length < 5; j--) if (isMaru(K[j])) prevMarus.push(K[j].range);
    const bigMaru = prevMarus.length ? Math.max(...prevMarus) : Infinity;
    if (a.type === 'normal' && b2.type === 'normal' && a.range >= 0.5 * bigMaru && b2.range >= 0.5 * bigMaru
      && isMaru(c2) && c2.range >= 0.5 * leftBig && beyond(bars[i].close, ext2)) {
      return { name: 'Special case: two normal candles + Maru (SC2)', code: 'SC2', start: i - 2, ext: up ? Math.max(ext2, bars[i].high) : Math.min(ext2, bars[i].low) };
    }
  }
  // P3: price action confirmation of a 2-candle pattern that started with a Maru but failed a condition.
  if ((c2.type === 'normal' || isMaru(c2)) && c2.dir === d) {
    for (let j = i - 2; j >= Math.max(1, i - 1 - CFG.confirmWithin); j--) {
      if (!(isMaru(K[j]) && K[j].dir === d)) continue;
      const ext = up ? Math.max(bars[j].high, bars[j + 1].high) : Math.min(bars[j].low, bars[j + 1].low);
      if (!beyond(bars[i].close, ext)) continue;
      // first close beyond the extreme only
      let earlier = false;
      for (let m = j + 2; m < i; m++) if (beyond(bars[m].close, ext)) { earlier = true; break; }
      if (!earlier) return { name: 'Price action confirmation (P3)', code: 'P3', start: j, ext: up ? Math.max(ext, bars[i].high) : Math.min(ext, bars[i].low) };
    }
  }
  return null;
}

// Valid breakout of `line` at candle i in direction d.
function breakoutAt(bars, K, i, d, line, pat = patternAt(bars, K, i, d)) {
  if (!pat || line === null || line === undefined) return null;
  const up = d === 'up';
  const beyond = (a) => (up ? a > line : a < line);
  if (pat.code === 'P1') return beyond(bars[i - 1].close) && beyond(bars[i].close) ? pat : null;
  if (pat.code === 'P2') {
    const b = bars[i - 1];
    const body = Math.abs(b.close - b.open) || 1e-9;
    const part = up ? b.close - Math.max(b.open, line) : Math.min(b.open, line) - b.close;
    return part / body > CFG.p2BreakBody && beyond(bars[i].close) ? pat : null;
  }
  return beyond(bars[i].close) ? pat : null;
}

// One pass over the candles: structure state at every candle.
function analyse(bars) {
  if (cache.has(bars)) return cache.get(bars);
  const n = bars.length;
  const K = classify(bars);
  const atr = atrSeries(bars);
  const st = new Array(n).fill(null);
  const events = [];
  if (n < 60) { const res = { K, atr, st, events }; cache.set(bars, res); return res; }

  // Start: direction of the first 50 candles; KL = their extreme on the other side.
  const w = bars.slice(0, 50);
  let trend = bars[49].close >= bars[0].close ? 'up' : 'down';
  let recent = trend === 'up' ? Math.max(...w.map((b) => b.high)) : Math.min(...w.map((b) => b.low));
  let kl = trend === 'up' ? Math.min(...w.map((b) => b.low)) : Math.max(...w.map((b) => b.high));
  let klTime = bars[0].time, recentTime = bars[49].time;
  let pbExt = null, pbValid = false, pbInRange = false, pbTime = null, brt = null, brtTime = null, lastChange = null, imb = null;
  let range = null, lastGap = -99, poi = null, fbo = null, llStart = null;
  // POI (smart money order block, our reading): the last opposite-colour candle before the impulse that made
  // a valid breakout. Up trend: the last DOWN candle at or before the pullback low. Invalid once price closes through it.
  const findPoi = (i, d) => {
    let ext = i;
    for (let j = i; j >= Math.max(1, i - 15); j--) if (d === 'up' ? bars[j].low < bars[ext].low : bars[j].high > bars[ext].high) ext = j;
    for (let j = ext; j >= Math.max(1, ext - 3); j--) {
      if (K[j].dir && K[j].dir !== d) return { low: bars[j].low, high: bars[j].high, time: bars[j].time, dir: d };
    }
    return { low: bars[ext].low, high: bars[ext].high, time: bars[ext].time, dir: d };
  };

  for (let i = 50; i < n; i++) {
    const b = bars[i], k = K[i];
    const up = trend === 'up';
    const ev = [];
    // Gap: open far from the previous close.
    if (Math.abs(b.open - bars[i - 1].close) > CFG.gapVsMedian * (k.med || k.range) && Math.abs(b.open - bars[i - 1].close) > 0.15 * (atr[i] || 1)) { lastGap = i; ev.push('gap'); }

    // Range: closes stay inside a big anchor candle for 2-5 candles.
    if (range) {
      const bu = breakoutAt(bars, K, i, 'up', range.high), bd = breakoutAt(bars, K, i, 'down', range.low);
      const outside = b.close > range.high || b.close < range.low;
      range.out = outside ? (range.out || 0) + 1 : 0;
      if (bu || bd) { ev.push(`range break ${bu ? 'up' : 'down'}`); range = null; }
      else if (range.out >= CFG.rangeExitCloses) { ev.push('left range (no valid breakout)'); range = null; }
      else if (i - range.anchor > 40) range = null;
    }
    if (!range) {
      for (let a = i - CFG.rangeMin; a >= Math.max(0, i - CFG.rangeMax); a--) {
        const A0 = bars[a], ka = K[a];
        if (!(isMaru(ka) || (ka.type === 'pinbar')) || ka.range < CFG.rangeAnchorVsMedian * (ka.med || ka.range)) continue;
        let inside = true;
        for (let m = a + 1; m <= i; m++) if (bars[m].close > A0.high || bars[m].close < A0.low) { inside = false; break; }
        if (inside && i - a >= CFG.rangeMin) { range = { high: A0.high, low: A0.low, anchor: a, time: A0.time, kind: isMaru(ka) ? 'Maru' : 'Pinbar', out: 0 }; ev.push('range'); break; }
      }
    }

    const patUp = patternAt(bars, K, i, 'up'), patDown = patternAt(bars, K, i, 'down');
    const withPat = up ? patUp : patDown, againstPat = up ? patDown : patUp;

    // Trend change: valid breakout of the key level.
    const klBreak = breakoutAt(bars, K, i, up ? 'down' : 'up', kl, againstPat);
    if (klBreak) {
      ev.push(`trend change ${up ? 'down' : 'up'}`);
      const newKl = recent; // the top (bottom) of the last pulse becomes the new KL
      trend = up ? 'down' : 'up';
      kl = newKl; klTime = recentTime;
      recent = up ? b.low : b.high; recentTime = b.time;
      pbExt = null; pbValid = false; brt = null; imb = null; lastChange = b.time;
      poi = findPoi(i, trend);
    } else {
      // Pulse extends while no valid pullback has formed.
      if (!pbValid && (up ? b.high > recent : b.low < recent)) { recent = up ? b.high : b.low; recentTime = b.time; pbExt = null; }
      else {
        if (pbExt === null || (up ? b.low < pbExt : b.high > pbExt)) { pbExt = up ? b.low : b.high; pbTime = b.time; }
        if (againstPat && !pbValid) { pbValid = true; pbInRange = !!range; ev.push(`valid pullback ${againstPat.code}`); }
      }
      // New pulse: valid breakout of the recent high (low) after a valid pullback.
      if (pbValid) {
        const rb = breakoutAt(bars, K, i, trend, recent, withPat);
        if (rb) {
          ev.push(`valid breakout ${rb.code}`);
          if (!pbInRange && pbExt !== null) { kl = pbExt; klTime = pbTime; } else ev.push('KL kept (pullback formed in a range)');
          brt = recent; brtTime = recentTime;
          recent = up ? b.high : b.low; recentTime = b.time;
          pbExt = null; pbValid = false;
          poi = findPoi(i, trend);
        }
      }
    }
    // Imbalance (fair value gap) in the trend direction: candle i-2 and candle i do not overlap.
    if (trend === 'up' && bars[i - 2].high < b.low && isMaru(K[i - 1])) imb = { low: bars[i - 2].high, high: b.low, time: bars[i - 1].time };
    if (trend === 'down' && bars[i - 2].low > b.high && isMaru(K[i - 1])) imb = { low: b.high, high: bars[i - 2].low, time: bars[i - 1].time };
    if (imb && (trend === 'up' ? b.close < imb.low : b.close > imb.high)) imb = null; // filled through

    if (poi && (trend === 'up' ? b.close < poi.low : b.close > poi.high)) poi = null; // closed through: used up

    // Fake breakout: a close beyond the recent high/low or the KL with no valid pattern, back inside within 3 candles.
    if (!ev.some((x) => x.startsWith('valid breakout') || x.startsWith('trend change') || x.startsWith('range break'))) {
      const lines = [{ name: 'recent ' + (trend === 'up' ? 'high' : 'low'), price: recent, d: trend }, { name: 'key level', price: kl, d: trend === 'up' ? 'down' : 'up' }];
      if (!fbo) {
        for (const L of lines) {
          const prevIn = L.d === 'up' ? bars[i - 1].close <= L.price : bars[i - 1].close >= L.price;
          if (prevIn && (L.d === 'up' ? b.close > L.price : b.close < L.price)) { fbo = { ...L, i }; break; }
        }
      } else if (i - fbo.i > 3) fbo = null;
      else if (fbo.d === 'up' ? b.close < fbo.price : b.close > fbo.price) { ev.push(`fake breakout of the ${fbo.name}`); fbo = null; }
    } else fbo = null;

    // Low-liquidity range: 4+ small candles (Dojis) in a row. They break easily; we only note them.
    if (k.type === 'doji') { if (llStart === null) llStart = i; if (i - llStart === 3) ev.push('low-liquidity range'); }
    else llStart = null;

    st[i] = {
      trend, kl, klTime, recent, recentTime, pbExt, pbValid, brt, brtTime, imb, poi: poi ? { ...poi } : null, range: range ? { ...range } : null,
      gap: i - lastGap < CFG.gapSkip, lastChange, patUp, patDown,
    };
    if (ev.length) events.push({ i, time: b.time, ev });
  }
  const res = { K, atr, st, events };
  cache.set(bars, res);
  return res;
}

// Index of the last bar fully closed at time t.
function lastClosed(bars, t, secs) {
  let lo = 0, hi = bars.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].time + secs <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

const SECS = { '15min': 900, '1h': 3600, '4h': 14400 };

// Market cycle: the higher-TF zone where a base-TF wave in direction d is expected to end.
// Same direction as the higher TF: its recent high/low. Opposite: its key level or POI in front of price.
function cycleEnd(hs, d, price) {
  if (!hs) return null;
  const up = d === 'up';
  const front = (x) => x !== null && x !== undefined && (up ? x > price : x < price);
  if (hs.trend === d) return front(hs.recent) ? { name: `recent ${up ? 'high' : 'low'}`, price: hs.recent } : null;
  const cands = [];
  if (front(hs.kl)) cands.push({ name: 'key level', price: hs.kl });
  if (hs.poi) { const p = up ? hs.poi.low : hs.poi.high; if (front(p)) cands.push({ name: 'POI', price: p }); }
  if (!cands.length) return null;
  return cands.reduce((a, c) => (Math.abs(c.price - price) < Math.abs(a.price - price) ? c : a));
}

// The NCI SOP at closed base candle i:
// H1 condition -> M15 trend -> zone -> momentum -> confirmation -> entry / SL / TP (RR >= 2) -> no range, no gap.
// rules: { base: '15min'|'1h', zones: ['kl','brt','imb'], rrMin }
function evaluate(ctx, i, rules = {}) {
  const S = require('./strategy');
  const R = { base: '15min', zones: ['kl', 'brt'], rrMin: 2, lookback: 4, padAtr: 0.35, rejection: false, tpMode: 'recent', momentum: true, ...rules };
  const bars = R.base === '15min' ? ctx.m15 : ctx.h1;
  const htfBars = R.base === '15min' ? ctx.h1 : ctx.h4;
  if (!bars || !htfBars || i < 120) return null;
  const secs = SECS[R.base], htfSecs = SECS[R.base === '15min' ? '1h' : '4h'];
  const X = analyse(bars), s = X.st[i];
  if (!s) return null;
  const tClose = bars[i].time + secs;
  const hi = lastClosed(htfBars, tClose, htfSecs);
  const HX = analyse(htfBars), hs = hi >= 0 ? HX.st[hi] : null;
  if (!hs) return null;
  const b = bars[i], k = X.K[i], atr = X.atr[i] || 1;
  const up = s.trend === 'up', dir = s.trend;
  const tfName = R.base === '15min' ? 'M15' : 'H1', htfName = R.base === '15min' ? 'H1' : 'H4';

  // CKL = key level when the higher timeframe agrees (confluence). UKL = key level when it does not
  // (unconfluence): allowed only if the strategy includes 'ukl', and the target is capped at the higher-TF zone.
  const agree = !!hs.trend && hs.trend === s.trend;
  const ukl = !agree && R.zones.includes('ukl');
  // Market cycle: where does the current base-TF wave end? At the higher-TF recent high/low when they agree,
  // or at the higher-TF key level / POI in front of price when they do not.
  const cyc = cycleEnd(hs, s.trend, b.close);
  // Zones in the trend direction (where a pullback should end).
  const zones = [];
  const pad = R.padAtr * atr;
  if ((R.zones.includes('kl') && agree || ukl) && s.kl !== null) zones.push({ id: ukl ? 'ukl' : 'kl', name: ukl ? 'Key level against the ' + (R.base === '15min' ? 'H1' : 'H4') + ' trend (UKL)' : 'Key level (CKL)', low: up ? s.kl : s.kl - pad, high: up ? s.kl + pad : s.kl });
  if (agree && R.zones.includes('poi') && s.poi) zones.push({ id: 'poi', name: 'Order block (POI)', low: s.poi.low, high: s.poi.high });
  if (agree && R.zones.includes('brt') && s.brt !== null) zones.push({ id: 'brt', name: 'Break & retest of old recent ' + (up ? 'high' : 'low') + ' (BRT)', low: s.brt - pad / 2, high: s.brt + pad / 2 });
  if (agree && R.zones.includes('imb') && s.imb) zones.push({ id: 'imb', name: 'Imbalance (IMB)', low: s.imb.low, high: s.imb.high });
  // A zone is "hit" if one of the last `lookback` candles (default 4) traded into it.
  const look = bars.slice(Math.max(0, i - R.lookback + 1), i + 1);
  const hit = zones.filter((z) => look.some((x) => x.low <= z.high && x.high >= z.low));
  let pat = up ? s.patUp : s.patDown;
  // CNII extra candle patterns (only when rules.rejection): a rejection pin bar (long wick into the zone,
  // close in the trend half) or an engulfing candle that swallows the previous candle's body.
  if (!pat && R.rejection && i > 0) {
    const p0 = bars[i - 1], bodyHi = Math.max(b.open, b.close), bodyLo = Math.min(b.open, b.close), rng = b.high - b.low || 1;
    const wick = up ? bodyLo - b.low : b.high - bodyHi;
    const closeOk = up ? (b.close - b.low) / rng >= 0.6 : (b.high - b.close) / rng >= 0.6;
    const pin = wick >= 0.5 * rng && closeOk && rng >= 0.8 * (k.med || rng);
    const engulf = (up ? b.close > b.open && p0.close < p0.open : b.close < b.open && p0.close > p0.open)
      && bodyHi >= Math.max(p0.open, p0.close) && bodyLo <= Math.min(p0.open, p0.close) && (bodyHi - bodyLo) >= 0.5 * (k.med || rng);
    if (pin) pat = { code: 'RJ', name: up ? 'Bullish rejection pin bar (CNII)' : 'Bearish rejection pin bar (CNII)' };
    else if (engulf) pat = { code: 'EG', name: up ? 'Bullish engulfing (CNII)' : 'Bearish engulfing (CNII)' };
  }
  const recentBigAgainst = [i - 2, i - 1].some((j) => isMaru(X.K[j]) && X.K[j].dir !== dir && X.K[j].range > 1.5 * (X.K[j].med || X.K[j].range));
  const inZoneNow = hit.length > 0;

  // Plan: entry at the close, stop beyond the pullback extreme / zone, target = recent high (beginner rule).
  const entry = b.close;
  const zoneEdge = hit.length ? (up ? Math.min(...hit.map((z) => z.low)) : Math.max(...hit.map((z) => z.high))) : (s.kl ?? entry);
  const swingEdge = up ? Math.min(...look.map((x) => x.low)) : Math.max(...look.map((x) => x.high));
  const stopRaw = up ? Math.min(zoneEdge, swingEdge) - 0.15 * atr : Math.max(zoneEdge, swingEdge) + 0.15 * atr;
  const stopDist = A.round(Math.max(Math.abs(entry - stopRaw), 0.5 * atr));
  const stop = A.round(up ? entry - stopDist : entry + stopDist);
  let target = s.recent;
  // tpMode 'fixed' (CNII option): target is always rrMin x the stop, instead of the recent high/low.
  if (R.tpMode === 'fixed' || (up ? target <= entry : target >= entry)) target = up ? entry + R.rrMin * stopDist : entry - R.rrMin * stopDist;
  // UKL: never aim past the higher-timeframe zone that ends this wave.
  if (ukl && cyc && (up ? cyc.price < target : cyc.price > target)) target = cyc.price;
  // Market cycle finished: the base wave already reached the higher-TF end zone -> wait for a new trend.
  // (Only checked when the base trend runs against the higher TF: a wave WITH the higher TF is what makes its new highs.)
  const cycleDone = !agree && !!cyc && (up ? s.recent >= cyc.price - pad : s.recent <= cyc.price + pad);
  const rr = A.round(Math.abs(target - entry) / stopDist, 2);
  const session = S.sessionInfo(new Date(tClose * 1000));

  const checks = [
    { id: 'htf', label: R.zones.includes('ukl') ? `${htfName} condition: trends agree (CKL), or trade the key level against ${htfName} with a capped target (UKL)` : `${htfName} trend agrees with ${tfName} trend (condition)`, pass: agree || ukl, detail: `${htfName} ${hs.trend}, ${tfName} ${s.trend}${ukl ? ' · unconfluence (UKL)' : ''}${hs.range ? ` (${htfName} is in a range)` : ''}` },
    { id: 'cycle', label: `${tfName} market cycle not finished (wave has not reached the ${htfName} end zone yet)`, pass: !cycleDone, detail: cyc ? `${htfName} ${cyc.name} ${A.round(cyc.price)}${cycleDone ? ': already reached, wait for a new trend' : ''}` : 'No end zone in front' },
    { id: 'structure', label: `${tfName} structure: key level and recent ${up ? 'high' : 'low'} defined`, pass: s.kl !== null && s.recent !== null, detail: `KL ${A.round(s.kl)} · recent ${up ? 'high' : 'low'} ${A.round(s.recent)}` },
    { id: 'range', label: 'Not in a range (skip ranges, wait for a valid breakout)', pass: !s.range, detail: s.range ? `${s.range.kind} range ${A.round(s.range.low)}–${A.round(s.range.high)}` : 'No range' },
    { id: 'zone', label: `Pullback reached a zone in the last ${R.lookback} candles (${R.zones.map((z) => z.toUpperCase()).join(' / ')})`, pass: inZoneNow, detail: hit.length ? hit.map((z) => `${z.name} ${A.round(z.low)}–${A.round(z.high)}`).join('; ') : zones.map((z) => `${z.name} ${A.round(z.low)}–${A.round(z.high)}`).join('; ') || 'No zone yet' },
    { id: 'momentum', label: 'Momentum into the zone is fading (no big Maru against the trend in the last 2 candles)', pass: !R.momentum || !recentBigAgainst, detail: recentBigAgainst ? (R.momentum ? 'Strong counter Maru just printed: wait' : 'Strong counter Maru (not checked in this version)') : 'OK' },
    { id: 'trigger', label: `Confirmation: valid ${up ? 'bullish' : 'bearish'} pattern on the last closed ${tfName} candle`, pass: !!pat, detail: pat ? pat.name : `Last candle: ${k.type}${k.dir ? ' ' + k.dir : ''}` },
    { id: 'rr', label: R.tpMode === 'fixed' ? `TP at ${R.rrMin}x the stop distance` : `TP at the recent ${up ? 'high' : 'low'} gives RR >= ${R.rrMin}`, pass: rr >= R.rrMin, detail: `1:${rr}` },
    { id: 'gap', label: 'No gap in the last 4 candles', pass: !s.gap, detail: s.gap ? 'Gap: skip and watch' : 'OK' },
    { id: 'session', label: 'London or New York session (CAT 10:00-23:00, not Friday after 21:00)', pass: session.tradeable, detail: session.name },
  ];
  const passed = checks.filter((c) => c.pass).length;
  return {
    price: b.close, atr: A.round(atr), ema50: null, bias: s.trend, dir, entryTf: tfName,
    trends: { daily: { direction: hs.trend || 'sideways' }, h4: { direction: s.trend } },
    structure: { bias: s.trend === 'up' ? 'bullish' : 'bearish', kl: s.kl, recent: s.recent },
    levels: [], entryLevels: [], pivots: null, fib: null,
    nciZones: zones.map((z) => ({ low: A.round(Math.min(z.low, z.high)), high: A.round(Math.max(z.low, z.high)), reasons: [z.name], strength: 2, distance: A.round(Math.max(0, up ? b.close - Math.max(z.low, z.high) : Math.min(z.low, z.high) - b.close)) })),
    confluences: hit.map((z) => z.name), pattern: { name: pat ? pat.name : `${k.type}${k.dir ? ' ' + k.dir : ''}`, dir: pat ? dir : null },
    session, nci: { kl: s.kl, recent: s.recent, brt: s.brt, imb: s.imb, poi: s.poi, range: s.range, htfTrend: hs.trend, htfKl: hs.kl, htfRecent: hs.recent, htfPoi: hs.poi, cycleEnd: cyc, cycleDone, zoneType: hit.length ? hit[0].id : null, agree },
    plan: { direction: up ? 'BUY' : 'SELL', entry: A.round(entry), stop, target: A.round(target), stopDist, rr },
    checks, passed, total: checks.length,
    verdict: checks.every((c) => c.pass) ? 'VALID NCI SETUP' : 'NO TRADE: wait',
  };
}

// For the chart overlay and lessons: candle types, patterns and structure for the last `count` candles.
function overlay(bars, count = 300) {
  const X = analyse(bars);
  const from = Math.max(50, bars.length - count);
  const candles = [], patterns = [];
  for (let i = from; i < bars.length; i++) {
    const k = X.K[i];
    if (k.type !== 'normal') candles.push({ time: bars[i].time, type: k.type, dir: k.dir });
    const s = X.st[i];
    if (s && s.patUp) patterns.push({ time: bars[i].time, dir: 'up', code: s.patUp.code, name: s.patUp.name });
    if (s && s.patDown) patterns.push({ time: bars[i].time, dir: 'down', code: s.patDown.code, name: s.patDown.name });
  }
  const last = X.st[bars.length - 1];
  return {
    candles, patterns, events: X.events.filter((e) => e.i >= from).map((e) => ({ time: e.time, ev: e.ev })),
    state: last ? { trend: last.trend, kl: A.round(last.kl), recent: A.round(last.recent), brt: last.brt ? A.round(last.brt) : null, imb: last.imb, poi: last.poi, range: last.range, gap: last.gap, pbValid: last.pbValid } : null,
  };
}

module.exports = { CFG, classify, patternAt, breakoutAt, analyse, evaluate, overlay, lastClosed, cycleEnd };
