// "20 cases" assignments from your coach's course, built from real past gold candles and graded by the NCI rules.
// 6 candle cases, 5 key-level cases, 3 trend cases, 6 valid/invalid pullback-or-breakout cases.
const NCI = require('./nci');

const rnd = (n) => Math.floor(Math.random() * n);
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const r2 = (x) => Math.round(x * 100) / 100;
const NAME = { maru: 'Maru', smaru: 'Special Maru', pinbar: 'Pinbar', doji: 'Doji', normal: 'Normal' };
const slice = (c, from, to) => c.slice(Math.max(0, from), Math.min(c.length, to + 1)).map((b) => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close }));

function pickSpread(list, n) {
  // spread picks over the history so cases come from different days
  if (list.length <= n) return shuffle([...list]);
  const out = [], step = list.length / n;
  for (let k = 0; k < n; k++) out.push(list[Math.floor(k * step + rnd(Math.max(1, Math.floor(step))))]);
  return out;
}

function build(m15, h1) {
  const cases = [];
  const sets = [{ c: m15, tf: 'M15', interval: '15min' }, { c: h1, tf: 'H1', interval: '1h' }];
  const usable = (c, i) => i > 150 && i < c.length - 10; // real past: at least 10 candles ago

  // 1. Candle types (6): two Maru, one Special Maru if any, Pinbar, Doji, Normal
  {
    const { c, tf, interval } = sets[0];
    const X = NCI.analyse(c);
    const want = ['maru', 'pinbar', 'doji', 'normal', 'smaru', 'maru'];
    want.forEach((type) => {
      const idx = []; for (let i = 0; i < c.length; i++) if (usable(c, i) && X.K[i].type === type) idx.push(i);
      if (!idx.length) return;
      const i = idx[rnd(idx.length)], k = X.K[i];
      cases.push({
        kind: 'candle', tf, interval, candles: slice(c, i - 45, i + 3), mark: { time: c[i].time },
        q: 'What type is the candle marked with the arrow?', options: ['Maru', 'Special Maru', 'Pinbar', 'Doji', 'Normal'], answer: NAME[type],
        explain: `Length ${r2(k.range)} $, body ${r2(k.body)} $ = ${Math.round((k.body / k.range) * 100)}% of the candle. Typical candle (median of last 20) is ${r2(k.med)} $. ` +
          { maru: 'Body ≥ 70%: Maru.', smaru: 'Body ≥ 50% with the close in the last 10% and a long tail: Special Maru.', pinbar: 'Body < 50% and at least the typical size: a big candle that could not decide: Pinbar.', doji: 'Smaller than half the typical candle: Doji.', normal: 'Not a Maru, not big enough for a Pinbar, not small enough for a Doji: Normal.' }[type],
      });
    });
  }
  // 2. Key level (5) and 3. trend (3): moments where the structure is clear
  sets.forEach(({ c, tf, interval }, si) => {
    const X = NCI.analyse(c);
    const idx = []; for (let i = 0; i < c.length; i++) {
      const s = X.st[i];
      if (!usable(c, i) || !s || s.range || s.kl === null) continue;
      if (s.lastChange && c[i].time - s.lastChange < (si ? 3600 : 900) * 10) continue;
      const lo = Math.min(...c.slice(i - 80, i + 1).map((b) => b.low)), hi = Math.max(...c.slice(i - 80, i + 1).map((b) => b.high));
      if (s.kl < lo || s.kl > hi) continue; // KL must be visible on the chart
      idx.push(i);
    }
    pickSpread(idx, si ? 2 : 3).forEach((i) => {
      const s = X.st[i];
      const lo = Math.min(...c.slice(i - 80, i + 1).map((b) => b.low)), hi = Math.max(...c.slice(i - 80, i + 1).map((b) => b.high));
      let decoy = s.brt && Math.abs(s.brt - s.kl) > (hi - lo) * 0.08 && Math.abs(s.brt - s.recent) > (hi - lo) * 0.08 ? s.brt : null;
      if (decoy === null) decoy = s.trend === 'up' ? lo + (s.kl - lo) * 0.35 - (hi - lo) * 0.05 : hi - (hi - s.kl) * 0.35 + (hi - lo) * 0.05;
      if (Math.abs(decoy - s.kl) < (hi - lo) * 0.06) decoy = (s.kl + s.recent) / 2;
      const lines = shuffle([{ price: r2(s.kl), right: true }, { price: r2(s.recent) }, { price: r2(decoy) }]).map((l, k) => ({ ...l, label: 'ABC'[k] }));
      cases.push({
        kind: 'kl', tf, interval, candles: slice(c, i - 80, i), lines: lines.map(({ price, label }) => ({ price, label })),
        q: `The ${tf} trend is ${s.trend}. Which line is the key level at the last candle?`, options: lines.map((l) => l.label), answer: lines.find((l) => l.right).label,
        explain: `Key level ${r2(s.kl)}: the ${s.trend === 'up' ? 'low' : 'high'} of the last valid pullback before the last valid breakout. ${r2(s.recent)} is the recent ${s.trend === 'up' ? 'high' : 'low'}${decoy === s.brt ? `, and ${r2(decoy)} is the old recent ${s.trend === 'up' ? 'high' : 'low'} (BRT zone)` : ''}.`,
      });
    });
    pickSpread(idx.filter((i) => i % 7 === 3), si ? 1 : 2).forEach((i) => {
      const s = X.st[i];
      cases.push({
        kind: 'trend', tf, interval, candles: slice(c, i - 90, i),
        q: `What is the ${tf} trend at the last candle (NCI rules)?`, options: ['Up', 'Down'], answer: s.trend === 'up' ? 'Up' : 'Down',
        explain: `Trend ${s.trend}: the key level ${r2(s.kl)} has not had a valid breakout${s.lastChange ? `; the trend last changed on ${new Date((s.lastChange + 7200) * 1000).toUTCString().slice(0, 22)} CAT` : ''}. Recent ${s.trend === 'up' ? 'high' : 'low'} ${r2(s.recent)}.`,
      });
    });
  });
  // 4. Valid vs invalid pullback / breakout (6): 3 valid, 3 invalid (fake breakouts)
  {
    const { c, tf, interval } = sets[0];
    const X = NCI.analyse(c);
    const valid = X.events.filter((e) => usable(c, e.i) && e.ev.some((x) => /^valid (pullback|breakout)/.test(x)));
    const fake = X.events.filter((e) => usable(c, e.i) && e.ev.some((x) => x.startsWith('fake breakout')));
    pickSpread(valid, 3).forEach((e) => {
      const i = e.i, s = X.st[i], prev = X.st[i - 1] || s;
      const isBo = e.ev.some((x) => x.startsWith('valid breakout'));
      const pat = isBo ? (prev.trend === 'up' ? s.patUp : s.patDown) : (prev.trend === 'up' ? s.patDown : s.patUp);
      if (!pat) return;
      cases.push({
        kind: 'pbbo', tf, interval, candles: slice(c, i - 50, i), box: { from: c[pat.start].time, to: c[i].time },
        lines: isBo ? [{ price: r2(prev.recent), label: 'line' }] : [],
        q: isBo ? `Trend ${prev.trend}. Is the boxed move a VALID breakout of the line?` : `Trend ${prev.trend}. Is the boxed move a VALID pullback?`, options: ['Valid', 'Invalid'], answer: 'Valid',
        explain: `Valid: ${pat.name}. ${({ P1: 'Two Marus of similar size, the second closing further.', P2: 'A big Maru, then a small candle (≤ 30%) holding beyond its 50% level.', P3: 'Price action confirmation: a candle closed beyond the pattern’s extreme within 4 candles.', SC1: 'Two big Marus, then a close beyond both.', SC2: 'Two normal candles, then a big Maru closing beyond both.' })[pat.code] || ''}`,
      });
    });
    pickSpread(fake, 3).forEach((e) => {
      const i = e.i, s = X.st[i];
      const f = e.ev.find((x) => x.startsWith('fake breakout'));
      const line = f.includes('key level') ? s.kl : s.recent;
      let j = i - 1; while (j > i - 4 && !(Math.abs(c[j].close - line) < Math.abs(c[j - 1].close - line) && ((c[j].close - line) * (c[j - 1].close - line) < 0))) j--;
      cases.push({
        kind: 'pbbo', tf, interval, candles: slice(c, i - 50, i), box: { from: c[Math.max(j, i - 3)].time, to: c[i].time },
        lines: [{ price: r2(line), label: 'line' }],
        q: `Trend ${s.trend}. Is the boxed move a VALID breakout of the line?`, options: ['Valid', 'Invalid'], answer: 'Invalid',
        explain: `Invalid: price closed beyond ${r2(line)} without a valid pattern (no P1, P2, P3 or special case) and came back inside within 3 candles. A fake breakout (FBO).`,
      });
    });
  }
  return shuffle(cases).slice(0, 20).map((x, k) => ({ n: k + 1, ...x }));
}

module.exports = { build };
