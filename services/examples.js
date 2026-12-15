// Finds real teaching examples in past gold data: bounces, breakouts, structure breaks, Fibonacci pullbacks,
// pivot reactions, entry candles and stop placement. Each example only uses data available at that moment,
// then shows what happened next. Failures are included on purpose: they teach as much as wins.
const A = require('./analysis');
const S = require('./strategy');

const C = { gold: '#e2b54a', up: '#26a69a', down: '#ef5350', white: '#ffffff', blue: '#5b9cff', purple: '#b48cff', orange: '#f0a33a' };
const n0 = (x) => Math.round(x).toLocaleString('en-US');
const n2 = (x) => (Math.round(x * 100) / 100).toFixed(2);

function atrSeries(c, p = 14) {
  const out = new Array(c.length).fill(null);
  let v = null;
  for (let i = 1; i < c.length; i++) {
    const tr = Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close));
    v = v === null ? tr : (v * (p - 1) + tr) / p;
    if (i >= p) out[i] = v;
  }
  return out;
}
function ago(t, now) {
  const days = (now - t) / 86400;
  if (days < 1.5) return 'yesterday';
  if (days < 6.5) return `${Math.round(days)} days ago`;
  if (days < 10.5) return 'about a week ago';
  if (days < 17.5) return 'about two weeks ago';
  if (days < 24.5) return 'about three weeks ago';
  if (days < 45) return 'about a month ago';
  return `about ${Math.round(days / 30)} months ago`;
}
function catDate(t) {
  return new Date((t + 7200) * 1000).toLocaleString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
// What happened in the next `bars` candles: best move in our favour and worst against us.
function after(c, i, dir, bars = 12) {
  const xs = c.slice(i + 1, i + 1 + bars);
  if (xs.length < bars) return null; // not enough history yet to know the outcome
  const ref = c[i].close;
  const best = dir === 'up' ? Math.max(...xs.map((b) => b.high)) - ref : ref - Math.min(...xs.map((b) => b.low));
  const worst = dir === 'up' ? ref - Math.min(...xs.map((b) => b.low)) : Math.max(...xs.map((b) => b.high)) - ref;
  const end = xs.at(-1).close - ref;
  return { best, worst, end: dir === 'up' ? end : -end, bars: xs.length, lastTime: xs.at(-1).time };
}
// Pick a spread of examples across time: recent, ~1 week, ~2 weeks, ~1 month; include a failure if there is one.
function pick(list, now, max = 4) {
  if (!list.length) return [];
  const sorted = [...list].sort((a, b) => b.time - a.time);
  const buckets = [3, 9, 16, 40, 999].map((d) => now - d * 86400);
  const chosen = [];
  let prev = now + 1;
  buckets.forEach((edge) => {
    const inB = sorted.filter((e) => e.time < prev && e.time >= edge && !chosen.includes(e));
    const best = inB.sort((a, b) => (b.score || 0) - (a.score || 0))[0];
    if (best && chosen.length < max) chosen.push(best);
    prev = edge;
  });
  const fail = sorted.find((e) => e.outcome && !e.outcome.good);
  if (fail && !chosen.includes(fail) && chosen.every((e) => e.outcome.good)) { if (chosen.length >= max) chosen.pop(); chosen.push(fail); }
  const win = sorted.filter((e) => e.outcome && e.outcome.good).sort((a, b) => (b.score || 0) - (a.score || 0))[0];
  if (win && !chosen.includes(win) && chosen.every((e) => !e.outcome.good)) { if (chosen.length >= max) chosen.shift(); chosen.push(win); }
  return chosen.sort((a, b) => b.time - a.time);
}
function base(c, i, interval, secs, before = 40, afterBars = 20) {
  return { time: c[i].time, interval, from: c[Math.max(0, i - before)].time, to: (c[Math.min(c.length - 1, i + afterBars)] || c.at(-1)).time + secs };
}
const shade = (c, i, bars, dir, good, secs) => {
  const xs = c.slice(i + 1, i + 1 + bars);
  if (!xs.length) return null;
  const hi = Math.max(...xs.map((b) => b.high)), lo = Math.min(...xs.map((b) => b.low));
  return { type: 'rect', points: [{ time: c[i].time + secs, price: dir === 'up' ? c[i].close : hi }, { time: xs.at(-1).time + secs, price: dir === 'up' ? hi : lo }], color: good ? C.up : C.down, text: 'what happened next' };
};

// ---------- finders ----------
// Price returns to a price where an earlier swing turned, and reacts again.
function levelRetests(c, interval, secs, now) {
  const atr = atrSeries(c);
  const sw = A.swings(c, 3);
  const out = [];
  sw.forEach((p, k) => {
    const a = atr[p.index];
    if (!a || p.index > c.length - 4) return;
    const earlier = sw.slice(0, k).filter((q) => q.index < p.index - 8 && q.index > p.index - 200 && Math.abs(q.price - p.price) <= a * 0.6);
    if (!earlier.length) return;
    const dir = p.type === 'low' ? 'up' : 'down';
    const i = Math.min(p.index + 3, c.length - 2); // swing is only confirmed 3 candles later
    const res = after(c, p.index, dir, 12);
    if (!res) return;
    const good = res.best >= 1.5 * a && res.worst < 1.5 * a;
    const first = earlier[earlier.length - 1];
    const kind = p.type === 'low' ? 'support' : 'resistance';
    out.push({
      ...base(c, p.index, interval, secs, 50, 16), score: earlier.length + res.best / a,
      title: `${kind === 'support' ? 'Bounce at support' : 'Rejection at resistance'} ${n0(p.price)}`,
      marks: [
        { type: 'hline', points: [{ time: p.time, price: p.price }], color: kind === 'support' ? C.up : C.down, text: kind },
        { type: 'pointer', points: [{ time: first.time, price: first.price }], text: 'first turn', color: C.white },
        { type: 'pointer', points: [{ time: p.time, price: p.price }], text: 'came back', color: C.gold },
        shade(c, p.index, 12, dir, good, secs),
      ].filter(Boolean),
      story: [
        `On ${catDate(first.time)}, price turned ${dir === 'up' ? 'up' : 'down'} at about ${n0(first.price)}. That made it a ${kind} level.`,
        `On ${catDate(p.time)}, price came back to the same area, ${n0(p.price)}.`,
        good
          ? `${dir === 'up' ? 'Buyers' : 'Sellers'} defended it again. Over the next ${res.bars} candles price moved ${n0(res.best)} dollars ${dir === 'up' ? 'up' : 'down'}. That is about ${n2(res.best / a)} times the A T R.`
          : `This time the level did not hold well. Price only moved ${n0(res.best)} dollars our way, but ${n0(res.worst)} dollars against. Levels are areas of interest, not guarantees. That is why we wait for a signal candle and always use a stop.`,
      ],
      outcome: { good, text: good ? `+${n0(res.best)} $ move` : 'Level failed' },
      i,
    });
  });
  return out;
}

// Breaks above a swing high, then comes back to test it from above (role reversal).
function breakoutRetests(c, interval, secs) {
  const atr = atrSeries(c);
  const sw = A.swings(c, 3);
  const out = [];
  sw.forEach((p) => {
    const a = atr[p.index];
    if (!a) return;
    const up = p.type === 'high';
    let k = p.index + 4;
    while (k < Math.min(c.length, p.index + 80) && !(up ? c[k].close > p.price + 0.3 * a : c[k].close < p.price - 0.3 * a)) k++;
    if (k >= Math.min(c.length, p.index + 80)) return;
    for (let r = k + 2; r < Math.min(c.length - 1, k + 20); r++) {
      const touched = up ? c[r].low <= p.price + 0.5 * a : c[r].high >= p.price - 0.5 * a;
      if (!touched) continue;
      const held = up ? c[r].close > p.price - 0.3 * a : c[r].close < p.price + 0.3 * a;
      const dir = up ? 'up' : 'down';
      const res = after(c, r, dir, 12);
      if (!res) return;
      const good = held && res.best >= 1.5 * a && res.worst < 1.5 * a;
      out.push({
        ...base(c, r, interval, secs, 45, 16), score: res.best / a,
        title: `Breakout and retest at ${n0(p.price)}`,
        marks: [
          { type: 'hline', points: [{ time: p.time, price: p.price }], color: C.gold, text: up ? 'old resistance' : 'old support' },
          { type: 'pointer', points: [{ time: c[k].time, price: c[k].close }], text: 'breakout', color: C.white },
          { type: 'pointer', points: [{ time: c[r].time, price: up ? c[r].low : c[r].high }], text: 'retest', color: C.gold },
          shade(c, r, 12, dir, good, secs),
        ],
        story: [
          `Price had turned ${up ? 'down' : 'up'} at ${n0(p.price)} on ${catDate(p.time)}, so that was ${up ? 'resistance' : 'support'}.`,
          `On ${catDate(c[k].time)}, a candle closed clearly ${up ? 'above' : 'below'} it. That is a breakout.`,
          `Then on ${catDate(c[r].time)}, price came back to test the level from the other side. Old ${up ? 'resistance' : 'support'} was now acting as ${up ? 'support' : 'resistance'}.`,
          good ? `It held. Over the next ${res.bars} candles price moved ${n0(res.best)} dollars in the breakout direction.` : `This retest failed. Price moved ${n0(res.worst)} dollars back through the level. When a retest fails, the breakout was false, and a stop beyond the level protects you.`,
        ],
        outcome: { good, text: good ? `+${n0(res.best)} $ move` : 'False breakout' }, i: r,
      });
      return;
    }
  });
  return out;
}

// Close beyond the last confirmed swing = break of structure.
function structureBreaks(c, interval, secs) {
  const atr = atrSeries(c);
  const sw = A.swings(c, 3);
  const out = [];
  let lastHigh = null, lastLow = null, si = 0, lastBreak = -99;
  for (let i = 10; i < c.length - 1; i++) {
    while (si < sw.length && sw[si].index + 3 <= i) { if (sw[si].type === 'high') lastHigh = sw[si]; else lastLow = sw[si]; si++; }
    const a = atr[i];
    if (!a || i - lastBreak < 10) continue;
    let dir = null, lvl = null;
    if (lastHigh && c[i].close > lastHigh.price && c[i - 1].close <= lastHigh.price) { dir = 'up'; lvl = lastHigh; }
    if (lastLow && c[i].close < lastLow.price && c[i - 1].close >= lastLow.price) { dir = 'down'; lvl = lastLow; }
    if (!dir) continue;
    lastBreak = i;
    const res = after(c, i, dir, 20);
    if (!res) continue;
    const good = res.best >= 2 * a && res.worst < 1.5 * a;
    out.push({
      ...base(c, i, interval, secs, 50, 22), score: res.best / a,
      title: `Break of structure ${dir === 'up' ? 'upwards' : 'downwards'} at ${n0(lvl.price)}`,
      marks: [
        { type: 'hline', points: [{ time: lvl.time, price: lvl.price }], color: dir === 'up' ? C.up : C.down, text: dir === 'up' ? 'last swing high' : 'last swing low' },
        { type: 'pointer', points: [{ time: lvl.time, price: lvl.price }], text: 'swing', color: C.white },
        { type: 'pointer', points: [{ time: c[i].time, price: c[i].close }], text: 'BOS', color: C.gold },
        shade(c, i, 20, dir, good, secs),
      ],
      story: [
        `The last swing ${dir === 'up' ? 'high' : 'low'} before this was ${n0(lvl.price)}, on ${catDate(lvl.time)}.`,
        `On ${catDate(c[i].time)}, a candle closed ${dir === 'up' ? 'above' : 'below'} it. That is a break of structure. It tells us ${dir === 'up' ? 'buyers' : 'sellers'} are taking control.`,
        good ? `Over the next ${res.bars} candles price continued ${n0(res.best)} dollars ${dir}.` : `But it did not follow through. Price moved ${n0(res.worst)} dollars the other way. A single break is a clue, not a signal. We still wait for a pullback and an entry candle.`,
      ],
      outcome: { good, text: good ? `+${n0(res.best)} $ follow-through` : 'No follow-through' }, i,
    });
  }
  return out;
}

// Closes back across the 50 EMA and stays there.
function emaCrosses(c, interval, secs) {
  const e = A.ema(c, 50);
  const em = new Map(e.map((p) => [p.time, p.value]));
  const atr = atrSeries(c);
  const out = [];
  let last = -99;
  for (let i = 60; i < c.length - 4; i++) {
    const v0 = em.get(c[i - 1].time), v1 = em.get(c[i].time);
    if (!v0 || !v1 || i - last < 15) continue;
    const dir = c[i - 1].close < v0 && c[i].close > v1 ? 'up' : c[i - 1].close > v0 && c[i].close < v1 ? 'down' : null;
    if (!dir) continue;
    const stayed = [1, 2, 3].every((k) => (dir === 'up' ? c[i + k].close > em.get(c[i + k].time) : c[i + k].close < em.get(c[i + k].time)));
    if (!stayed) continue;
    last = i;
    const res = after(c, i + 3, dir, 20);
    if (!res) continue;
    const good = res.best >= 2 * atr[i];
    out.push({
      ...base(c, i, interval, secs, 50, 24), score: res.best / atr[i], showEma: true,
      title: `Price crossed ${dir === 'up' ? 'above' : 'below'} the 50 EMA`,
      marks: [{ type: 'pointer', points: [{ time: c[i].time, price: c[i].close }], text: `cross ${dir}`, color: C.gold }, shade(c, i + 3, 20, dir, good, secs)],
      story: [
        `On ${catDate(c[i].time)}, price closed ${dir === 'up' ? 'above' : 'below'} the yellow 50 E M A line, and stayed there for three more candles.`,
        good ? `That was the start of a move. Price went ${n0(res.best)} dollars ${dir} over the next ${res.bars} candles.` : `But the move faded. Price only went ${n0(res.best)} dollars further. In choppy markets price crosses the average again and again. That is why we also need structure to agree.`,
      ],
      outcome: { good, text: good ? `+${n0(res.best)} $ trend` : 'Choppy, no trend' }, i,
    });
  }
  return out;
}

// A pullback into the 38.2-61.8% zone of a clear leg: did the trend continue?
function fibPullbacks(c, interval, secs) {
  const atr = atrSeries(c);
  const sw = A.swings(c, 3);
  const out = [];
  for (let k = 1; k < sw.length; k++) {
    const a0 = sw[k - 1], a1 = sw[k];
    if (a0.type === a1.type) continue;
    const a = atr[a1.index];
    const range = Math.abs(a1.price - a0.price);
    if (!a || range < 4 * a) continue;
    const up = a0.type === 'low';
    const z1 = up ? a1.price - range * 0.382 : a1.price + range * 0.382;
    const z2 = up ? a1.price - range * 0.618 : a1.price + range * 0.618;
    for (let i = a1.index + 1; i < Math.min(c.length - 1, a1.index + 40); i++) {
      const broke = up ? c[i].low < a0.price : c[i].high > a0.price;
      if (broke) break;
      const inZone = up ? c[i].low <= z1 && c[i].low >= z2 - 0.3 * a : c[i].high >= z1 && c[i].high <= z2 + 0.3 * a;
      if (!inZone) continue;
      const dir = up ? 'up' : 'down';
      const res = after(c, i, dir, 20);
      if (!res) break;
      const newExtreme = c.slice(i + 1, i + 21).some((b) => (up ? b.high > a1.price : b.low < a1.price));
      const good = newExtreme && res.worst < 1.5 * a;
      out.push({
        ...base(c, i, interval, secs, Math.min(60, i - a0.index + 10), 22), score: range / a,
        title: `Fibonacci pullback in a ${up ? 'rise' : 'fall'} (${n0(range)} $ leg)`,
        marks: [
          { type: 'fib', points: [{ time: a0.time, price: a0.price }, { time: a1.time, price: a1.price }], color: C.gold },
          { type: 'pointer', points: [{ time: c[i].time, price: up ? c[i].low : c[i].high }], text: 'golden zone', color: C.white },
          shade(c, i, 20, dir, good, secs),
        ],
        story: [
          `Price moved ${up ? 'up' : 'down'} from ${n0(a0.price)} to ${n0(a1.price)}. That is a ${n0(range)} dollar leg.`,
          `Then it pulled back. On ${catDate(c[i].time)}, it reached the golden zone, between ${n0(Math.min(z1, z2))} and ${n0(Math.max(z1, z2))}.`,
          good ? `From there the trend continued and made a new ${up ? 'high' : 'low'}. Price moved ${n0(res.best)} dollars in the trend direction.` : `This time the trend did not continue. ${res.worst > res.best ? `Price fell a further ${n0(res.worst)} dollars against the trend.` : 'Price went sideways.'} Fibonacci shows where to look, not what will happen.`,
        ],
        outcome: { good, text: good ? 'Trend continued' : 'Pullback kept going' }, i,
      });
      break;
    }
  }
  return out;
}

// Engulfing / pin bar candles that formed at an earlier swing level.
function signalCandles(c, interval, secs) {
  const atr = atrSeries(c);
  const sw = A.swings(c, 3);
  const out = [];
  let last = -99;
  for (let i = 30; i < c.length - 2; i++) {
    const a = atr[i];
    if (!a || i - last < 6) continue;
    const pat = S.candlePattern(c[i], c[i - 1]);
    if (!pat.dir || /Strong/.test(pat.name)) continue;
    const lvl = sw.find((q) => q.index < i - 5 && q.index > i - 150 && Math.abs((pat.dir === 'up' ? c[i].low : c[i].high) - q.price) <= 0.5 * a);
    if (!lvl) continue;
    last = i;
    const res = after(c, i, pat.dir, 12);
    if (!res) continue;
    const good = res.best >= 1.5 * a && res.worst < 1.2 * a;
    out.push({
      ...base(c, i, interval, secs, 40, 15), score: res.best / a,
      title: `${pat.name} at ${n0(lvl.price)}`,
      marks: [
        { type: 'hline', points: [{ time: lvl.time, price: lvl.price }], color: C.gold, text: 'level' },
        { type: 'rect', points: [{ time: c[i].time - secs / 2, price: c[i].high }, { time: c[i].time + secs / 2, price: c[i].low }], color: C.white },
        { type: 'pointer', points: [{ time: c[i].time, price: pat.dir === 'up' ? c[i].low : c[i].high }], text: pat.name, color: C.gold },
        shade(c, i, 12, pat.dir, good, secs),
      ],
      story: [
        `On ${catDate(c[i].time)}, a ${pat.name.toLowerCase()} formed right at ${n0(lvl.price)}, a level where price had turned before.`,
        pat.name.includes('engulfing') ? `An engulfing candle's body swallows the whole body of the candle before it. It shows ${pat.dir === 'up' ? 'buyers' : 'sellers'} suddenly took over.` : `A pin bar has a long wick and a small body. The long wick shows price was pushed ${pat.dir === 'up' ? 'down and rejected' : 'up and rejected'}.`,
        good ? `It worked: price moved ${n0(res.best)} dollars ${pat.dir} in the next ${res.bars} candles.` : `It failed: price moved ${n0(res.worst)} dollars against it. One candle is never enough on its own. It must line up with trend and levels.`,
      ],
      outcome: { good, text: good ? `+${n0(res.best)} $` : 'Signal failed' }, i,
    });
  }
  return out;
}

// Daily pivots: first touch of S1, P or R1 each day and whether price bounced.
function pivotReactions(h1, daily, secs) {
  const atr = atrSeries(h1);
  const out = [];
  for (let d = 1; d < daily.length; d++) {
    const piv = A.pivots(daily.slice(d - 1, d + 1));
    const start = daily[d].time, end = start + 86400;
    const idx = h1.map((b, i) => i).filter((i) => h1[i].time >= start && h1[i].time < end);
    if (idx.length < 6) continue;
    for (const key of ['S1', 'R1', 'P']) {
      const lvl = piv[key];
      const i = idx.find((j) => j > idx[0] && h1[j].low <= lvl && h1[j].high >= lvl);
      if (i === undefined || !atr[i]) continue;
      const from = h1[i - 1].close > lvl ? 'above' : 'below';
      const dir = from === 'above' ? 'up' : 'down';
      const res = after(h1, i, dir, 8);
      if (!res) continue;
      const good = res.best >= atr[i] && res.worst < atr[i];
      out.push({
        ...base(h1, i, '1h', secs, 30, 10), score: res.best / atr[i],
        title: `Reaction at the daily ${key} pivot ${n0(lvl)}`,
        marks: ['R1', 'P', 'S1'].map((k) => ({ type: 'hline', points: [{ time: start, price: piv[k] }], color: k === key ? C.purple : '#6b5a8f', text: k }))
          .concat([{ type: 'pointer', points: [{ time: h1[i].time, price: lvl }], text: `touch ${key}`, color: C.gold }, shade(h1, i, 8, dir, good, secs)]),
        story: [
          `On ${catDate(start)}, the pivots came from the day before: high ${n0(piv.H)}, low ${n0(piv.L)}, close ${n0(piv.C)}. So P was ${n0(piv.P)}, R1 ${n0(piv.R1)} and S1 ${n0(piv.S1)}.`,
          `At ${catDate(h1[i].time)}, price came down from ${from} and touched ${key}.`,
          good ? `It reacted: price moved ${n0(res.best)} dollars back ${dir} within ${res.bars} hours.` : `It did not react much and moved ${n0(res.worst)} dollars through it. Pivots work best when they line up with other levels.`,
        ],
        outcome: { good, text: good ? 'Pivot held' : 'Pivot broke' }, i,
      });
      break;
    }
  }
  return out;
}

// Two stops on the same bounce: a tight one vs the 1.5 ATR rule.
function stopExamples(c, interval, secs, now) {
  return levelRetests(c, interval, secs, now).filter((e) => e.outcome.good).map((e) => {
    const i = e.i - 3 >= 0 ? e.i - 3 : e.i;
    const atr = atrSeries(c)[i];
    const dir = c[i].type;
    const isLow = e.title.startsWith('Bounce');
    const entry = c[i + 3]?.close || c[i].close;
    const tight = isLow ? c[i].low - 0.2 * atr : c[i].high + 0.2 * atr;
    const wide = isLow ? Math.min(c[i].low - 0.3 * atr, entry - 1.5 * atr) : Math.max(c[i].high + 0.3 * atr, entry + 1.5 * atr);
    const xs = c.slice(i + 4, i + 20);
    const tightHit = xs.some((b) => (isLow ? b.low <= tight : b.high >= tight));
    const wideHit = xs.some((b) => (isLow ? b.low <= wide : b.high >= wide));
    return { ...e, tightHit, wideHit, score: (tightHit && !wideHit ? 10 : 0) + e.score,
      title: `Tight stop vs ATR stop at ${n0(c[i][isLow ? 'low' : 'high'])}`,
      marks: [
        { type: 'hline', points: [{ time: c[i].time, price: entry }], color: C.white, text: 'entry' },
        { type: 'hline', points: [{ time: c[i].time, price: tight }], color: C.orange, text: 'tight stop' },
        { type: 'hline', points: [{ time: c[i].time, price: wide }], color: C.down, text: '1.5 ATR stop' },
        ...e.marks.filter((m) => m.type === 'rect'),
      ],
      story: [
        `Here price bounced from a level, and a trader could ${isLow ? 'buy' : 'sell'} at ${n0(entry)}.`,
        `A tight stop just ${isLow ? 'below' : 'above'} the wick, at ${n0(tight)}, risks only ${n0(Math.abs(entry - tight))} dollars. Our rule stop, at ${n0(wide)}, risks ${n0(Math.abs(entry - wide))} dollars, which is at least one and a half A T R.`,
        tightHit && !wideHit ? 'Look what happened: the tight stop was hit by a normal wiggle, and then price went our way without us. The wider stop survived and caught the move.'
          : tightHit ? 'In this case both stops were hit. That happens, and it is why we only risk one percent.'
          : 'This time even the tight stop survived. But you cannot know that in advance, so we use the rule every time.',
      ],
      outcome: { good: !wideHit, text: tightHit && !wideHit ? 'Tight stop lost, ATR stop won' : wideHit ? 'Both stopped' : 'Both survived' },
    };
  });
}

// Biggest hourly candles and average movement by hour of day (Zambia time).
function sessionStats(h1) {
  const byHour = Array.from({ length: 24 }, (_, h) => ({ hour: h, sum: 0, n: 0 }));
  h1.forEach((b) => { const h = (new Date(b.time * 1000).getUTCHours() + 2) % 24; byHour[h].sum += b.high - b.low; byHour[h].n++; });
  return byHour.map((x) => ({ hour: x.hour, avgRange: x.n ? A.round(x.sum / x.n, 2) : 0, candles: x.n }));
}
function bigCandles(c, interval, secs) {
  return c.map((b, i) => ({ b, i })).slice(-500).sort((x, y) => (y.b.high - y.b.low) - (x.b.high - x.b.low)).slice(0, 6).map(({ b, i }) => {
    const r = b.high - b.low;
    const hour = (new Date(b.time * 1000).getUTCHours() + 2) % 24;
    return {
      ...base(c, i, interval, secs, 30, 10), score: r,
      title: `A ${n0(r)} dollar hour`,
      marks: [{ type: 'rect', points: [{ time: b.time - secs / 2, price: b.high }, { time: b.time + secs / 2, price: b.low }], color: C.gold }, { type: 'pointer', points: [{ time: b.time, price: b.high }], text: `${n0(r)} $`, color: C.gold }],
      story: [
        `On ${catDate(b.time)}, gold moved ${n0(r)} dollars from low to high in one hour.`,
        `With zero point zero one lots that is ${n0(r)} dollars of profit or loss. With zero point one lots, ${n0(r * 10)} dollars.`,
        hour >= 15 && hour <= 22 ? 'Notice the time. Most of the biggest candles come in the afternoon and evening in Zambia, when New York is open and American news is released.' : 'Big moves can come at any hour, often around news. Always know your risk before the move, not after.',
      ],
      outcome: { good: true, text: `${n0(r)} $ range` }, i,
    };
  });
}

function backtestExamples(bt, h1, secs) {
  return bt.trades.map((t) => {
    const up = t.direction === 'BUY';
    const good = t.r > 0;
    return {
      time: t.time, interval: '1h', from: t.time - 50 * secs, to: (t.exitTime || t.time) + 12 * secs, score: Math.abs(t.r),
      title: `${t.direction} at ${n0(t.entry)}: ${t.result === 'win' ? `win +${t.r}R` : t.result === 'loss' ? 'loss −1R' : t.result === 'open' ? 'still open' : `closed after 3 days ${t.r}R`}`,
      marks: [
        { type: 'rect', points: [{ time: t.time, price: t.entry }, { time: t.exitTime || t.time + 10 * secs, price: t.target }], color: C.up, text: 'target' },
        { type: 'rect', points: [{ time: t.time, price: t.entry }, { time: t.exitTime || t.time + 10 * secs, price: t.stop }], color: C.down, text: 'stop' },
        { type: 'pointer', points: [{ time: t.time, price: t.entry }], text: `${t.direction}`, color: C.white },
        { type: 'pointer', points: [{ time: t.exitTime, price: t.exit }], text: good ? 'target hit' : t.result === 'loss' ? 'stopped out' : 'exit', color: good ? C.up : C.down },
      ],
      story: [
        `On ${catDate(t.time)}, all six market rules passed. The bias was ${up ? 'up, so we only looked for buys' : 'down, so we only looked for sells'}.`,
        `The zone had: ${t.confluences.join(', and ')}. The entry candle was: ${t.pattern}.`,
        `Entry ${n0(t.entry)}, stop ${n0(t.stop)}, target ${n0(t.target)}. That is ${t.rr} to one.`,
        t.result === 'win' ? `Price reached the target on ${catDate(t.exitTime)}. A win of ${t.rr} times the risk.` : t.result === 'loss' ? `Price hit the stop on ${catDate(t.exitTime)}. A loss of one R. This is normal. Losses are part of every strategy, and we kept it small.` : t.result === 'open' ? 'This trade is still running.' : `Neither was hit within three days, so we closed it at ${n0(t.exit)}, for ${t.r} R.`,
      ],
      outcome: { good, text: t.result === 'open' ? 'open' : `${t.r > 0 ? '+' : ''}${t.r}R` },
    };
  });
}


// ---------- NCI market structure (your coach's course) ----------
const NCI = require('./nci');
const TYPE_NAME = { maru: 'Maru', smaru: 'special Maru', pinbar: 'Pinbar', doji: 'Doji', normal: 'Normal' };
const TYPE_STORY = {
  maru: 'Body is at least 70% of the whole candle: one side was in control from open to close. A consistent power.',
  smaru: 'Body at least 50%, a long tail, and the close in the last 10% of the candle: a shock move that absorbed the other side. A super strong power.',
  pinbar: 'A big candle with a body under 50%: buyers and sellers fought hard and nobody won. Strong power, but undecided. We ignore its colour.',
  doji: 'A small candle: low power and indecision. Small Dojis often build low-liquidity ranges that break easily.',
};
// One clear recent example of each candle type.
function nciCandles(c, interval, secs) {
  const X = NCI.analyse(c);
  const out = [];
  ['maru', 'smaru', 'pinbar', 'doji'].forEach((type) => {
    let best = null;
    for (let i = c.length - 13; i > Math.max(60, c.length - 400); i--) {
      const k = X.K[i];
      if (k.type !== type) continue;
      const score = type === 'doji' ? 1 / k.range : k.range;
      if (!best || score > best.score) best = { i, score };
    }
    if (!best) return;
    const { i } = best, b = c[i], k = X.K[i];
    const pct = Math.round((k.body / k.range) * 100);
    out.push({
      ...base(c, i, interval, secs, 25, 12), score: 1, type,
      title: `${TYPE_NAME[type]}: body ${pct}% of the candle`,
      marks: [{ type: 'rect', points: [{ time: b.time - secs / 2, price: b.high }, { time: b.time + secs / 2, price: b.low }], color: type === 'doji' ? C.down : type === 'pinbar' ? C.blue : C.up },
        { type: 'pointer', points: [{ time: b.time, price: k.dir === 'down' ? b.high : b.low }], text: TYPE_NAME[type], color: C.gold }],
      story: [
        `On ${catDate(b.time)}: a ${TYPE_NAME[type]} candle. Total length ${n2(k.range)} dollars, body ${n2(k.body)} dollars, that is ${pct} percent.`,
        TYPE_STORY[type],
        'Remember the course rule: we do not read every candle. We read candles at key zones only, to understand the market picture.',
      ],
      outcome: { good: true, text: TYPE_NAME[type] },
    });
  });
  return out;
}
// Valid pullback and breakout patterns (P1 / P2 / P3) and what happened next.
function nciPatterns(c, interval, secs) {
  const X = NCI.analyse(c);
  const out = [];
  X.events.forEach((e) => {
    const vp = e.ev.find((x) => x.startsWith('valid pullback') || x.startsWith('valid breakout'));
    if (!vp || e.i > c.length - 13) return;
    const i = e.i, s = X.st[i], st = X.st[i - 1] || s;
    const isBreak = vp.startsWith('valid breakout');
    const dir = isBreak ? st.trend : st.trend === 'up' ? 'down' : 'up';
    const pat = dir === 'up' ? s.patUp : s.patDown;
    if (!pat) return;
    const nx = after(c, i, isBreak ? dir : st.trend, 12);
    if (!nx) return;
    const good = nx.end > 0;
    const line = isBreak ? st.recent : null;
    out.push({
      ...base(c, i, interval, secs, 30, 14), score: Math.abs(nx.end),
      title: `${isBreak ? 'Valid breakout' : 'Valid pullback'}: ${pat.name}`,
      marks: [
        { type: 'rect', points: [{ time: c[pat.start].time - secs / 2, price: Math.max(...c.slice(pat.start, i + 1).map((b) => b.high)) }, { time: c[i].time + secs / 2, price: Math.min(...c.slice(pat.start, i + 1).map((b) => b.low)) }], color: C.gold, text: pat.code },
        ...(line ? [{ type: 'hline', points: [{ time: c[i].time, price: line }], color: C.purple, text: 'breakout line' }] : []),
        shade(c, i, 12, isBreak ? dir : st.trend, good, secs),
      ].filter(Boolean),
      story: [
        `On ${catDate(c[i].time)}, the ${interval === '15min' ? 'M15' : 'H1'} trend was ${st.trend}.`,
        isBreak ? `After a valid pullback, price made a valid breakout of the recent ${dir === 'up' ? 'high' : 'low'} at ${n0(line)}. That moves the key level to the bottom of the pullback.` : `Price pulled back ${dir} with a valid pattern. A valid pullback shows real reversal pressure inside the trend; its extreme becomes the next key level once the trend breaks out again.`,
        pat.code === 'P1' ? 'Pattern 1: two Maru candles, the second closing beyond the first, both about the same size. A consistent pressure.' : pat.code === 'P2' ? 'Pattern 2: a big Maru, then a small candle no more than 30 percent of its size that stays on the Maru side of its 50 percent level. Strong and consistent.' : 'Pattern 3, price action confirmation: one condition failed, but within four candles a normal or Maru candle closed beyond the highest high or lowest low of the pattern. So the whole move is valid.',
        `Twelve candles later price was ${good ? `${n2(nx.end)} dollars in the trend direction` : `${n2(-nx.end)} dollars against the trend`}.`,
      ],
      outcome: { good, text: `${nx.end > 0 ? '+' : ''}${n2(nx.end)} $` },
    });
  });
  return out;
}
// Trend changes: a valid breakout of the key level.
function nciTrendChanges(c, interval, secs) {
  const X = NCI.analyse(c);
  return X.events.filter((e) => e.ev.some((x) => x.startsWith('trend change')) && e.i < c.length - 13).map((e) => {
    const i = e.i, prev = X.st[i - 1], s = X.st[i];
    const nx = after(c, i, s.trend, 20);
    const good = nx ? nx.end > 0 : true;
    return {
      ...base(c, i, interval, secs, 50, 20), score: nx ? Math.abs(nx.end) : 0,
      title: `Trend changed ${s.trend}: valid breakout of the key level ${n0(prev.kl)}`,
      marks: [{ type: 'hline', points: [{ time: c[i].time, price: prev.kl }], color: '#ff9f7a', text: `old KL ${n0(prev.kl)}` },
        { type: 'pointer', points: [{ time: c[i].time, price: c[i].close }], text: 'valid breakout', color: C.gold }, nx ? shade(c, i, 20, s.trend, good, secs) : null].filter(Boolean),
      story: [
        `The trend was ${prev.trend}, protected by the key level at ${n0(prev.kl)}.`,
        `On ${catDate(c[i].time)} price broke that key level with a valid pattern (${(s.trend === 'up' ? s.patUp : s.patDown)?.name || 'valid breakout'}). In NCI, that is the moment the trend changes.`,
        `The new key level is ${n0(s.kl)}, the far end of the last move.`,
        nx ? `Twenty candles later price had moved ${n2(Math.abs(nx.end))} dollars ${good ? 'in the new direction' : 'back against it, a reminder that no signal is certain'}.` : 'What happened next is still unfolding.',
      ],
      outcome: { good, text: nx ? `${nx.end > 0 ? '+' : ''}${n2(nx.end)} $` : 'open' },
    };
  });
}
// Ranges: closes stuck inside one big candle. Skip them and wait for a valid breakout.
function nciRanges(c, interval, secs) {
  const X = NCI.analyse(c);
  return X.events.filter((e) => e.ev.includes('range') && e.i < c.length - 25).map((e) => {
    const i = e.i, r = X.st[i].range;
    let endI = i, how = 'still in the range';
    for (let j = i + 1; j < Math.min(c.length, i + 60); j++) {
      const ev = X.events.find((x) => x.i === j);
      if (ev && ev.ev.some((x) => x.startsWith('range break') || x.startsWith('left range'))) { endI = j; how = ev.ev.find((x) => x.startsWith('range break') || x.startsWith('left range')); break; }
    }
    return {
      ...base(c, i, interval, secs, 20, Math.max(15, endI - i + 10)), score: endI - i,
      title: `${r.kind} range: ${n0(r.low)}–${n0(r.high)}`,
      marks: [{ type: 'rect', points: [{ time: c[r.anchor].time, price: r.high }, { time: c[endI].time + secs, price: r.low }], color: C.purple, text: 'RANGE: skip' }],
      story: [
        `On ${catDate(c[r.anchor].time)} a big ${r.kind} candle printed, and for the next candles every close stayed inside it.`,
        'NCI rule: that is a range. Skip trading inside a range and wait for a valid breakout.',
        how.startsWith('range break') ? `Here it ended with a valid breakout ${how.endsWith('up') ? 'up' : 'down'} on ${catDate(c[endI].time)}.` : how.startsWith('left') ? `Price left the range on ${catDate(c[endI].time)} without a valid pattern: be careful, that can be a fake breakout.` : 'It had not ended yet.',
      ],
      outcome: { good: true, text: `${endI - i} candles` },
    };
  });
}


// Market cycle: an M15 wave running AGAINST the H1 trend reaches the H1 key level / POI. The cycle is finished:
// wait for a new M15 trend in the H1 direction.
function nciCycles(m15, h1) {
  const X = NCI.analyse(m15), HX = NCI.analyse(h1);
  const out = [];
  let lastI = -999;
  for (let i = 200; i < m15.length - 25; i++) {
    const s = X.st[i]; if (!s) continue;
    const hi = NCI.lastClosed(h1, m15[i].time + 900, 3600); const hs = hi >= 0 ? HX.st[hi] : null;
    if (!hs || hs.trend === s.trend) continue;
    const cyc = NCI.cycleEnd(hs, s.trend, X.st[i - 1] ? m15[i - 1].close : m15[i].close);
    if (!cyc) continue;
    const pad = 0.35 * (X.atr[i] || 1);
    const reached = s.trend === 'up' ? m15[i].high >= cyc.price - pad : m15[i].low <= cyc.price + pad;
    if (!reached || i - lastI < 40) continue;
    lastI = i;
    // Did the M15 trend turn to the H1 direction within the next 60 candles?
    let turn = null;
    for (let j = i + 1; j < Math.min(m15.length, i + 60); j++) if (X.st[j] && X.st[j].trend === hs.trend) { turn = j; break; }
    const nx = after(m15, i, hs.trend, 24);
    const good = !!nx && nx.end > 0;
    out.push({
      ...base(m15, i, '15min', 900, 50, 40), score: nx ? Math.abs(nx.end) : 0,
      title: `M15 ${s.trend} wave reached the H1 ${cyc.name} ${n0(cyc.price)}: cycle finished`,
      marks: [{ type: 'hline', points: [{ time: m15[i].time, price: cyc.price }], color: '#fbbf24', text: `H1 ${cyc.name}` },
        { type: 'pointer', points: [{ time: m15[i].time, price: s.trend === 'up' ? m15[i].high : m15[i].low }], text: 'wave ends here?', color: C.gold },
        turn ? { type: 'pointer', points: [{ time: m15[turn].time, price: m15[turn].close }], text: `new M15 ${hs.trend} trend`, color: hs.trend === 'up' ? C.up : C.down } : null].filter(Boolean),
      story: [
        `On ${catDate(m15[i].time)} the H1 trend was ${hs.trend}, but M15 was running ${s.trend}. That M15 wave is only a pullback of H1.`,
        `Market cycle: an M15 wave against H1 usually ends at the H1 ${cyc.name}, here ${n0(cyc.price)}. Price reached it.`,
        'Your coach’s SOP: the M15 cycle has finished, so do not join the old M15 wave. Wait for a new M15 trend in the H1 direction.',
        turn ? `The new M15 ${hs.trend} trend started on ${catDate(m15[turn].time)}.` : 'No new M15 trend formed within 15 hours: the wait continued.',
      ],
      outcome: { good, text: nx ? `${nx.end > 0 ? '+' : ''}${n2(nx.end)} $ in H1 direction` : 'open' },
    });
  }
  return out;
}
// Fake breakouts and the special 3-candle cases.
function nciFakeAndSpecial(c, interval, secs) {
  const X = NCI.analyse(c);
  const out = [];
  X.events.forEach((e) => {
    const f = e.ev.find((x) => x.startsWith('fake breakout'));
    if (!f || e.i > c.length - 13) return;
    const i = e.i, s = X.st[i - 1] || X.st[i];
    const line = f.includes('key level') ? s.kl : s.recent;
    out.push({
      ...base(c, i, interval, secs, 30, 14), score: 1, kind: 'fbo',
      title: `Fake breakout of the ${f.replace('fake breakout of the ', '')} ${n0(line)}`,
      marks: [{ type: 'hline', points: [{ time: c[i].time, price: line }], color: C.purple, text: 'breakout line' },
        { type: 'pointer', points: [{ time: c[i].time, price: c[i].close }], text: 'back inside: FBO', color: C.down }],
      story: [
        `On ${catDate(c[i].time)} price closed beyond the ${f.replace('fake breakout of the ', '')} at ${n0(line)}, but without a valid pattern (no P1, P2, P3 or special case).`,
        'Within three candles it closed back inside. That is a fake breakout. Traders who jumped in early got trapped.',
        'Rule: a breakout only counts with a valid pattern. A failed breakout often builds a range: skip it and wait.',
      ],
      outcome: { good: true, text: 'avoided' },
    });
  });
  for (let i = 60; i < c.length - 13; i++) {
    const s = X.st[i]; if (!s) continue;
    const pat = [s.patUp, s.patDown].find((p) => p && p.code.startsWith('SC'));
    if (!pat) continue;
    const d = s.patUp === pat ? 'up' : 'down';
    const nx = after(c, i, d, 12); if (!nx) continue;
    out.push({
      ...base(c, i, interval, secs, 25, 14), score: Math.abs(nx.end), kind: 'sc',
      title: `${pat.name.replace(' (SC1)', '').replace(' (SC2)', '')} (${pat.code}), ${d}`,
      marks: [{ type: 'rect', points: [{ time: c[pat.start].time - secs / 2, price: Math.max(...c.slice(pat.start, i + 1).map((b) => b.high)) }, { time: c[i].time + secs / 2, price: Math.min(...c.slice(pat.start, i + 1).map((b) => b.low)) }], color: C.gold, text: pat.code },
        shade(c, i, 12, d, nx.end > 0, secs)].filter(Boolean),
      story: [
        `On ${catDate(c[i].time)}: a special 3-candle case.`,
        pat.code === 'SC1' ? 'Two big Marus (each at least half the size of the biggest candle just before), then the third candle closed beyond their highest high or lowest low. The third close confirms who won.' : 'Two normal candles, each at least half the size of the biggest recent Maru, then a big Maru that closed beyond both of them. Price action confirmation in three candles.',
        `Twelve candles later price was ${n2(Math.abs(nx.end))} dollars ${nx.end > 0 ? 'in the pattern direction' : 'against it'}.`,
      ],
      outcome: { good: nx.end > 0, text: `${nx.end > 0 ? '+' : ''}${n2(nx.end)} $` },
    });
  }
  return out;
}
// Range before vs after a pullback, and low-liquidity (Doji) ranges.
function nciRangeRules(c, interval, secs) {
  const X = NCI.analyse(c);
  const out = [];
  X.events.forEach((e) => {
    if (e.i > c.length - 13) return;
    const i = e.i;
    if (e.ev.includes('KL kept (pullback formed in a range)')) {
      const s = X.st[i];
      out.push({
        ...base(c, i, interval, secs, 40, 14), score: 2,
        title: `Pullback inside a range: key level NOT moved (${n0(s.kl)})`,
        marks: [{ type: 'hline', points: [{ time: c[i].time, price: s.kl }], color: '#ff9f7a', text: 'KL stays' },
          { type: 'pointer', points: [{ time: c[i].time, price: c[i].close }], text: 'valid breakout', color: C.gold }],
        story: [
          `On ${catDate(c[i].time)} price broke out to a new ${s.trend === 'up' ? 'high' : 'low'}, but the pullback before it formed after a range.`,
          'Course rule: if a valid pullback forms AFTER a range, it cannot define a valid key level. So the key level stays where it was.',
          'If the pullback had formed BEFORE the range, it would still count, just as a weaker key level.',
        ],
        outcome: { good: true, text: 'KL kept' },
      });
    }
    if (e.ev.includes('low-liquidity range')) {
      out.push({
        ...base(c, i, interval, secs, 25, 20), score: 1,
        title: 'Low-liquidity range: small Dojis',
        marks: [{ type: 'rect', points: [{ time: c[i - 3].time - secs / 2, price: Math.max(...c.slice(i - 3, i + 1).map((b) => b.high)) }, { time: c[i].time + secs / 2, price: Math.min(...c.slice(i - 3, i + 1).map((b) => b.low)) }], color: C.purple, text: 'low liquidity' }],
        story: [
          `On ${catDate(c[i].time)} four small Doji candles in a row made a tiny sideways area.`,
          'Your coach: these low-liquidity ranges break easily. Do not treat them like real ranges. Focus on the ranges made by a big Maru or big Pinbar.',
        ],
        outcome: { good: true, text: 'noted' },
      });
    }
  });
  return out;
}
// Trades from the full NCI toolkit, labelled by entry zone.
function nciZoneTrades(bt, secs, interval) {
  const tag = (t) => { const z = (t.confluences || []).join(' '); return /UKL/.test(z) ? 'UKL' : /POI/.test(z) ? 'POI' : /BRT/.test(z) ? 'BRT' : /IMB/.test(z) ? 'IMB' : 'CKL'; };
  return backtestExamples(bt, null, secs).map((e, k) => {
    const t = bt.trades[k], z = tag(t);
    const what = { CKL: 'Key level with the H1 trend (CKL)', UKL: 'Key level against the H1 trend (UKL): target capped at the H1 zone', POI: 'Order block (POI, smart money concept)', BRT: 'Break & retest of the old recent high/low (BRT)', IMB: 'Imbalance (IMB)' }[z];
    return { ...e, interval, zone: z, title: `${z}: ${e.title}`, story: [`Entry zone: ${what}.`, ...e.story.map((x) => x.replace('all six market rules passed', 'every NCI rule passed'))] };
  });
}

module.exports = { nciCycles, nciFakeAndSpecial, nciRangeRules, nciZoneTrades, nciCandles, nciPatterns, nciTrendChanges, nciRanges, levelRetests, breakoutRetests, structureBreaks, emaCrosses, fibPullbacks, signalCandles, pivotReactions, stopExamples, sessionStats, bigCandles, backtestExamples, pick, ago };
