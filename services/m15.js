// Aggressive mode entries: the H1 zone rules stay the same (D1 + H4 bias, H1 structure, 2+ confluences),
// but the entry candle is the last closed M15 candle instead of H1. That means earlier entries, a tighter
// stop (1 x H1 ATR, or the zone edge if further) and more trades. Only data known at that moment is used.
const S = require('./strategy');

const M = 900, H = 3600, H4 = 14400, DAY = 86400;
const M15_RULES = { atrMult: 1 };

function partial(bars, start, upto) {
  let o = null, h = -Infinity, l = Infinity, c = null;
  for (let j = upto; j >= 0 && bars[j].time >= start; j--) {
    const b = bars[j];
    if (c === null) c = b.close;
    o = b.open; h = Math.max(h, b.high); l = Math.min(l, b.low);
  }
  return c === null ? null : { time: start, open: o, high: h, low: l, close: c };
}
// index of the last bar with time + secs <= t (fully closed by time t)
function lastClosed(bars, t, secs) {
  let lo = 0, hi = bars.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].time + secs <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

// Evaluate at M15 candle k (just closed). ctx: { daily, h4, h1, m15 }.
function evalM15({ daily, h4, h1, m15 }, k, rules = {}, opts = {}) {
  const bar = m15[k];
  if (!bar || k < 1) return null;
  const tClose = bar.time + M;
  const hourStart = Math.floor(bar.time / H) * H;
  const h4Start = Math.floor(bar.time / H4) * H4;
  const dayStart = Math.floor(bar.time / DAY) * DAY;
  const hi = lastClosed(h1, tClose, H);
  const hPart = partial(m15, hourStart, k);
  const h1Hist = h1.slice(Math.max(0, hi - 300), hi + 1).filter((b) => b.time < hourStart);
  if (h1Hist.length < 120) return null;
  const entry = hPart && hPart.time + H > tClose ? [...h1Hist, hPart] : h1Hist;
  const d = lastClosed(daily, tClose, DAY), f = lastClosed(h4, tClose, H4);
  const dHist = daily.slice(Math.max(0, d - 300), d + 1).filter((b) => b.time < dayStart);
  const fHist = h4.slice(Math.max(0, f - 300), f + 1).filter((b) => b.time < h4Start);
  if (dHist.length < 60 || fHist.length < 60) return null;
  // Partial D1/H4 bars: closed H1 bars since the start of the period, plus the M15 bars of the current hour.
  const mix = (start) => {
    const xs = [...h1Hist.filter((b) => b.time >= start), ...(hPart && hPart.time >= start ? [hPart] : [])];
    if (!xs.length) return null;
    return { time: start, open: xs[0].open, high: Math.max(...xs.map((b) => b.high)), low: Math.min(...xs.map((b) => b.low)), close: xs.at(-1).close };
  };
  const dP = mix(dayStart), fP = mix(h4Start);
  const ev = S.evaluate({
    daily: dP ? [...dHist, dP] : dHist,
    h4: fP ? [...fHist, fP] : fHist,
    entry,
    triggerBars: { last: bar, prev: m15[k - 1] },
    at: new Date(tClose * 1000), closedOnly: true,
    balance: opts.balance ?? 100000, riskPct: opts.riskPct ?? 1,
    rules: { ...rules, ...M15_RULES },
  });
  ev.entryTf = 'M15';
  return ev;
}

module.exports = { evalM15, lastClosed, M15_RULES };
