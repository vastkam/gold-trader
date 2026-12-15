// Market data for XAU/USD with three providers:
//   twelvedata  real spot XAU/USD (free key, 800 credits/day, 8/min)  https://twelvedata.com
//   yahoo       COMEX gold futures GC=F, no key (unofficial endpoint, can change)
//   demo        generated practice data, used when no provider is reachable
// DATA_PROVIDER=auto picks twelvedata when TWELVE_DATA_API_KEY is set, otherwise yahoo, then falls back to demo.

const INTERVALS = {
  // M5 is only fetched for the daily briefing's timeframe table (1 extra credit per briefing). Demo data has no M5.
  '5min': { secs: 300, td: '5min', yahoo: { interval: '5m', range: '1mo' }, size: 3000, label: 'M5' },
  '15min': { secs: 900, td: '15min', yahoo: { interval: '15m', range: '60d' }, size: 5000, label: 'M15' },
  '1h': { secs: 3600, td: '1h', yahoo: { interval: '60m', range: '6mo' }, size: 2500, label: 'H1' },
  '4h': { secs: 14400, td: '4h', yahoo: { interval: '60m', range: '1y', aggregate: 14400 }, size: 800, label: 'H4' },
  '1day': { secs: 86400, td: '1day', yahoo: { interval: '1d', range: '2y' }, size: 400, label: 'D1' },
};

const CACHE_TTL_MS = Number(process.env.CACHE_TTL_SECONDS || 300) * 1000;
const cache = new Map();
let lastSource = null;
// Health of each timeframe's feed, so the site can say plainly when prices stopped updating.
const health = {};
// Twelve Data credits used today (UTC day, the same day Twelve Data counts). The free plan has 800 a day:
// when they run out every request fails until 00:00 UTC (02:00 Zambia time) and the candles freeze.
const credits = { day: null, used: 0, lastError: null };
function spendCredit() {
  const day = new Date().toISOString().slice(0, 10);
  if (credits.day !== day) { credits.day = day; credits.used = 0; credits.lastError = null; }
  credits.used += 1;
}

function providerName() {
  const p = (process.env.DATA_PROVIDER || 'auto').toLowerCase();
  if (p !== 'auto') return p;
  return process.env.TWELVE_DATA_API_KEY ? 'twelvedata' : 'yahoo';
}

function aggregate(candles, secs) {
  const out = [];
  let cur = null;
  for (const c of candles) {
    const bucket = Math.floor(c.time / secs) * secs;
    if (!cur || cur.time !== bucket) {
      if (cur) out.push(cur);
      cur = { time: bucket, open: c.open, high: c.high, low: c.low, close: c.close };
    } else {
      cur.high = Math.max(cur.high, c.high);
      cur.low = Math.min(cur.low, c.low);
      cur.close = c.close;
    }
  }
  if (cur) out.push(cur);
  return out;
}

// Weekly candles from daily ones. Weeks start on Sunday (UTC), so Sunday-evening bars join the new week.
function weekly(daily) {
  const W = 7 * 86400, SUN = 3 * 86400; // 1970-01-04 was a Sunday
  return aggregate(daily.map((c) => ({ ...c, time: c.time - SUN })), W).map((c) => ({ ...c, time: c.time + SUN }));
}

// ---------- Twelve Data ----------
async function twelveCandles(interval) {
  const cfg = INTERVALS[interval];
  spendCredit();
  const url = `https://api.twelvedata.com/time_series?symbol=XAU/USD&interval=${cfg.td}&outputsize=${cfg.size}&timezone=UTC&apikey=${encodeURIComponent(process.env.TWELVE_DATA_API_KEY || 'demo')}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const json = await res.json();
  if (json.status === 'error' || !json.values) { credits.lastError = json.message || String(res.status); throw new Error(`Twelve Data: ${json.message || res.status}`); }
  return json.values
    .map((v) => ({
      time: Math.floor(Date.parse(v.datetime.replace(' ', 'T') + 'Z') / 1000),
      open: +v.open, high: +v.high, low: +v.low, close: +v.close,
    }))
    .reverse();
}
async function twelvePrice() {
  spendCredit();
  const url = `https://api.twelvedata.com/price?symbol=XAU/USD&apikey=${encodeURIComponent(process.env.TWELVE_DATA_API_KEY || 'demo')}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  const json = await res.json();
  if (!json.price) throw new Error(`Twelve Data: ${json.message || res.status}`);
  return { price: +json.price, time: Math.floor(Date.now() / 1000) };
}

// ---------- Yahoo Finance (GC=F gold futures) ----------
async function yahooChart(interval, range) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=${interval}&range=${range}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 gold-coach' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Yahoo: HTTP ${res.status}`);
  const json = await res.json();
  const r = json.chart?.result?.[0];
  if (!r) throw new Error('Yahoo: empty result');
  return r;
}
async function yahooCandles(interval) {
  const cfg = INTERVALS[interval].yahoo;
  const r = await yahooChart(cfg.interval, cfg.range);
  const q = r.indicators.quote[0];
  let candles = r.timestamp
    .map((t, i) => ({ time: t, open: q.open[i], high: q.high[i], low: q.low[i], close: q.close[i] }))
    .filter((c) => [c.open, c.high, c.low, c.close].every((x) => typeof x === 'number'));
  if (cfg.aggregate) candles = aggregate(candles, cfg.aggregate);
  return candles.slice(-INTERVALS[interval].size);
}
async function yahooPrice() {
  const r = await yahooChart('1m', '1d');
  return { price: r.meta.regularMarketPrice, time: Math.floor(Date.now() / 1000) };
}

// ---------- Demo generator ----------
// Seeded random walk with trending and ranging phases so every lesson has something to look at.
const demo = { base: null };
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function isWeekend(t) {
  const d = new Date(t * 1000).getUTCDay();
  return d === 0 || d === 6;
}
function buildDemo() {
  const rand = mulberry32(20261212);
  const step = 900;
  const end = Math.floor(Date.now() / 1000 / step) * step;
  const start = end - 420 * 86400;
  const raw = [];
  let price = 3300;
  let drift = 0.00004;
  for (let t = start; t <= end; t += step) {
    if (isWeekend(t)) continue;
    if (rand() < 0.004) drift = (rand() - 0.42) * 0.00025; // regime change, slight upward tilt like gold's long-run trend
    const vol = 0.0011 * (0.6 + rand());
    const open = price;
    const moves = [0, 0, 0].map(() => (rand() - 0.5) * 2 * vol * open);
    const close = open * (1 + drift) + moves[0];
    const high = Math.max(open, close) + Math.abs(moves[1]) * 0.6;
    const low = Math.min(open, close) - Math.abs(moves[2]) * 0.6;
    raw.push({ time: t, open, high, low, close });
    price = close;
  }
  const scale = 4300 / raw.at(-1).close; // anchor the demo near recent real-world levels
  demo.base = raw.map((c) => ({
    time: c.time,
    open: +(c.open * scale).toFixed(2), high: +(c.high * scale).toFixed(2),
    low: +(c.low * scale).toFixed(2), close: +(c.close * scale).toFixed(2),
  }));
  demo.rand = mulberry32(Date.now() % 100000);
}
function demoCandles(interval) {
  if (!demo.base) buildDemo();
  const cfg = INTERVALS[interval];
  if (cfg.secs < 900) return []; // demo data is built from M15, so there is nothing smaller
  const candles = interval === '15min' ? demo.base.map((c) => ({ ...c })) : aggregate(demo.base, cfg.secs);
  return candles.slice(-cfg.size);
}
function demoTick() {
  if (!demo.base) buildDemo();
  const now = Math.floor(Date.now() / 1000);
  let last = demo.base.at(-1);
  const bucket = Math.floor(now / 900) * 900;
  if (bucket > last.time && !isWeekend(bucket)) {
    last = { time: bucket, open: last.close, high: last.close, low: last.close, close: last.close };
    demo.base.push(last);
  }
  const p = +(last.close + (demo.rand() - 0.5) * 1.6).toFixed(2);
  last.close = p;
  last.high = Math.max(last.high, p);
  last.low = Math.min(last.low, p);
  return { price: p, time: now };
}

// ---------- Public API ----------
async function getCandles(interval, { force = false } = {}) {
  if (!INTERVALS[interval]) throw new Error(`Unknown interval ${interval}`);
  const provider = providerName();
  const key = `${provider}:${interval}`;
  const hit = cache.get(key);
  if (!force && provider !== 'demo' && hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;
  let data;
  try {
    if (provider === 'twelvedata') data = { candles: await twelveCandles(interval), source: 'Twelve Data (XAU/USD spot)' };
    else if (provider === 'yahoo') data = { candles: await yahooCandles(interval), source: 'Yahoo Finance (GC=F gold futures)' };
    else data = { candles: demoCandles(interval), source: 'Demo practice data', demo: true };
  } catch (err) {
    const h = health[interval] = health[interval] || {};
    h.lastError = err.message; h.lastErrorAt = Date.now(); h.failures = (h.failures || 0) + 1;
    if (hit) {
      // Keep using the last good candles, but do NOT ask the provider again on every call (that burned the
      // free daily credits even faster). Try again in 60 s, and mark the data as stale so the signal
      // engine can warn instead of silently looking at frozen candles.
      const stale = { ...hit.data, stale: true, staleSince: hit.data.staleSince || hit.data.fetchedAt, warning: `${provider} unavailable: ${err.message}` };
      cache.set(key, { at: Date.now() - CACHE_TTL_MS + 60000, data: stale });
      return stale;
    }
    console.warn(`[data] ${provider} failed for ${interval}: ${err.message}. Using demo data.`);
    data = { candles: demoCandles(interval), source: 'Demo practice data', demo: true, warning: `${provider} unavailable: ${err.message}` };
    cache.set(key, { at: Date.now() - CACHE_TTL_MS + 60000, data }); // retry the real provider after 60 s
  }
  data.interval = interval;
  data.fetchedAt = Date.now();
  if (!data.demo) {
    cache.set(key, { at: Date.now(), data });
    const h = health[interval] = health[interval] || {};
    h.lastOk = Date.now(); h.failures = 0; h.lastCandle = data.candles.at(-1)?.time || null;
  }
  lastSource = data;
  return data;
}

// gold-api.com: free spot gold price, no key. Used for fast live ticks when LIVE_PRICE_PROVIDER=goldapi (default).
async function goldApiPrice() {
  const res = await fetch('https://api.gold-api.com/price/XAU', { signal: AbortSignal.timeout(8000) });
  const json = await res.json();
  if (!json.price) throw new Error('gold-api: no price');
  return { price: +json.price, time: Math.floor(Date.now() / 1000) };
}
function liveProvider() {
  const p = (process.env.LIVE_PRICE_PROVIDER || 'goldapi').toLowerCase();
  return p === 'same' ? providerName() : p;
}

let tickFailures = 0;
let liveFailures = 0;
let liveRetryAt = 0;
let lastPaidTick = 0;
let lastPrice = null;
async function getPrice() {
  const provider = providerName();
  if (provider === 'demo' || lastSource?.demo) return { ...demoTick(), source: 'demo', demo: true };
  // gold-api.com is free and polled every 10 s. After 5 failures in a row we pause it, but we now try it
  // again every 5 minutes (before, one short outage switched it off until the server restarted).
  if (liveProvider() === 'goldapi' && (liveFailures < 5 || Date.now() >= liveRetryAt)) {
    try { const p = await goldApiPrice(); liveFailures = 0; lastPrice = { ...p, source: 'gold-api.com spot' }; return lastPrice; }
    catch (err) {
      liveFailures += 1;
      if (liveFailures >= 5) liveRetryAt = Date.now() + 5 * 60e3;
      console.warn(`[live] gold-api failed (${err.message}), using ${provider}`);
    }
  }
  // The fallback costs a Twelve Data credit per call. The poll timer still runs every 10 s, so ask Twelve
  // Data at most every 2 minutes (as the free plan needs); in between, reuse the last price.
  // Before this fix a gold-api outage made the site spend ~360 credits an hour and run out of the daily 800
  // within hours, which froze the candles (and the robot's signals) for the rest of the day.
  // Yahoo has no credits but blocks servers that ask too often (HTTP 429), which would also break the
  // candle downloads, so it is asked at most every 30 s.
  if (Date.now() - lastPaidTick < (provider === 'twelvedata' ? 120e3 : 30e3)) return lastPrice;
  lastPaidTick = Date.now();
  try {
    const p = provider === 'twelvedata' ? await twelvePrice() : await yahooPrice();
    tickFailures = 0;
    lastPrice = { ...p, source: provider };
    return lastPrice;
  } catch (err) {
    tickFailures += 1;
    console.warn(`[live] ${provider} price failed: ${err.message}`);
    return null;
  }
}

function pollSeconds() {
  if (process.env.LIVE_POLL_SECONDS) return Number(process.env.LIVE_POLL_SECONDS);
  const p = providerName();
  if (p !== 'demo' && liveProvider() === 'goldapi' && liveFailures < 5) return 10;
  if (p === 'twelvedata') return 120; // keeps a free key under 800 credits/day
  if (p === 'yahoo') return 20;
  return 2;
}

function feedHealth() {
  return { provider: providerName(), credits: providerName() === 'twelvedata' ? { ...credits, limit: 800 } : null, intervals: { ...health }, liveFailures };
}

module.exports = { feedHealth, INTERVALS, getCandles, getPrice, pollSeconds, providerName, aggregate, weekly, lastSourceInfo: () => lastSource };
