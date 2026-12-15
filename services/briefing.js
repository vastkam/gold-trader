// Daily market briefing: what gold looks like today, in plain words.
// Built from CLOSED candles only, so a briefing never uses information from after its own time.
// Later the same day it is graded against what really happened, so you can see how often the
// read of the market was right, wrong, or flat, and learn from each one.
const md = require('./marketData');
const A = require('./analysis');
const S = require('./strategy');
const LAB = require('./lab');
const store = require('./store');
const notify = require('./notify');
const NEWS = require('./news');
const signals = require('./signals');
const NCI = require('./nci');
const ACCOUNT = require('./account');

let ioRef = null;
const H = 3600, H4S = 14400, DAY = 86400, CAT = 7200;
const n2 = (x) => (x === null || x === undefined ? '—' : (Math.round(x * 100) / 100).toFixed(2));
const usd = (x) => `$${Math.round(x).toLocaleString('en-US')}`;
const catMidnight = (t) => Math.floor((t + CAT) / DAY) * DAY - CAT; // unix time of 00:00 Zambia time
const catDay = (t) => new Date((t + CAT) * 1000).toISOString().slice(0, 10);
const catHM = (t) => new Date((t + CAT) * 1000).toISOString().slice(11, 16);
const weekday = (t) => new Date((t + CAT) * 1000).getUTCDay();

const DEFAULT_CFG = {
  on: true,
  time: process.env.BRIEFING_TIME || '09:30',
  nyOn: process.env.BRIEFING_NY !== 'off',
  nyTime: process.env.BRIEFING_NY_TIME || '14:30',
  telegram: true,
};
async function cfg() { return { ...DEFAULT_CFG, ...((await store.getSetting('briefing', {})) || {}) }; }
async function saveCfg(b) {
  const c = await cfg();
  const hm = (v) => (/^\d{1,2}:\d{2}$/.test(String(v)) ? String(v).padStart(5, '0') : null);
  if (b.on !== undefined) c.on = b.on === true || b.on === 'true';
  if (b.nyOn !== undefined) c.nyOn = b.nyOn === true || b.nyOn === 'true';
  if (b.telegram !== undefined) c.telegram = b.telegram === true || b.telegram === 'true';
  if (b.time && hm(b.time)) c.time = hm(b.time);
  if (b.nyTime && hm(b.nyTime)) c.nyTime = hm(b.nyTime);
  await store.setSetting('briefing', c);
  return c;
}

const closedBefore = (bars, secs, t) => bars.filter((b) => b.time + secs <= t);
const word = (d) => (d === 'up' ? 'up' : d === 'down' ? 'down' : 'sideways');
const structWord = (s) => ({
  bullish: 'higher highs and higher lows (HH/HL)', bearish: 'lower highs and lower lows (LH/LL)',
  'leaning bullish': 'mostly higher swings', 'leaning bearish': 'mostly lower swings', ranging: 'no clear swings (a range)',
}[s] || s);

// ---------- every timeframe at a glance ----------
// Trend and structure on M5 up to W1. The ones your active strategy reads are marked follow: true,
// worked out from the strategy's own settings (LAB.timeframes), so this stays right if you change strategy.
const TFS = [
  { key: '5min', label: 'M5', name: '5-minute', secs: 300 },
  { key: '15min', label: 'M15', name: '15-minute', secs: 900 },
  { key: '30min', label: 'M30', name: '30-minute', secs: 1800 },
  { key: '1h', label: 'H1', name: '1-hour', secs: H },
  { key: '4h', label: 'H4', name: '4-hour', secs: H4S },
  { key: '1day', label: 'D1', name: 'Daily', secs: DAY },
  { key: '1week', label: 'W1', name: 'Weekly', secs: 7 * DAY },
];
function timeframeTable(series, at, strategy, opts = {}) {
  const follow = LAB.timeframes(strategy, opts);
  const rows = TFS.map((tf) => {
    const f = follow.find((x) => x.tf === tf.key);
    const row = { key: tf.key, label: tf.label, name: tf.name, follow: !!f, role: f ? f.role : null };
    const bars = closedBefore(series[tf.key] || [], tf.secs, at).slice(-500);
    if (bars.length < 60) return { ...row, dir: null, structure: null, bos: null, note: tf.key === '5min' ? 'no M5 data (demo data or provider)' : 'not enough history' };
    const tr = A.trend(bars), st = A.marketStructure(bars.slice(-200), 3);
    row.dir = tr.direction; row.structure = st.bias; row.bos = st.bos || null;
    if (strategy.type === 'nci') {
      try { const x = NCI.analyse(bars).st[bars.length - 1]; row.nci = x ? x.trend : null; } catch { row.nci = null; }
    }
    return row;
  });
  // The trend your strategy uses on each followed timeframe: NCI trend for NCI strategies, otherwise the normal trend.
  const used = (r) => (strategy.type === 'nci' && r.nci ? r.nci : r.dir);
  const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
  const sideRows = rows.filter((r) => r.follow && r.dir && follow.find((x) => x.tf === r.key)?.side).reverse(); // highest first
  const entryRows = rows.filter((r) => r.follow && !follow.find((x) => x.tf === r.key)?.side).reverse();
  const dirs = sideRows.map(used);
  const agree = sideRows.length > 0 && dirs.every((d) => d === dirs[0]) && dirs[0] !== 'sideways';
  let followText = null;
  if (sideRows.length) {
    const names = list(sideRows.map((r) => `${r.label} (${word(used(r))})`));
    followText = sideRows.length > 1
      ? `Follow ${names}: ${agree ? `they agree, so look for ${dirs[0] === 'up' ? 'buys' : 'sells'} only.` : 'they do not agree, so no trade until they do.'}`
      : `Follow ${names}: ${agree ? `look for ${dirs[0] === 'up' ? 'buys' : 'sells'} only.` : 'no clear side, so no trade until it trends.'}`;
    if (entryRows.length) followText += ` Use ${list(entryRows.map((r) => r.label))} for the zone and the entry candle.`;
    followText += ' The other timeframes are background only.';
  }
  return { rows, followText, agree };
}

// ---------- build ----------
function analyse({ d1, h4, h1, m15, m5 = [] }, at, strategy, opts = {}) {
  const D = closedBefore(d1, DAY, at).slice(-300);
  const F = closedBefore(h4, H4S, at).slice(-400);
  const O = closedBefore(h1, H, at).slice(-500);
  if (D.length < 60 || F.length < 60 || O.length < 120) return null;
  const price = O.at(-1).close;
  const tD = A.trend(D), tF = A.trend(F), tO = A.trend(O);
  const sD = A.marketStructure(D.slice(-150), 3), sF = A.marketStructure(F.slice(-200), 3), sO = A.marketStructure(O.slice(-200), 3);
  const atrH1 = A.atr(O, 14), atrD = A.atr(D, 14);

  // Bias: the same rule the strategy uses. Daily and 4-hour must agree, otherwise stay out.
  let bias = 'STAY_OUT', lean = false;
  if (tD.direction === tF.direction && tD.direction !== 'sideways') bias = tD.direction === 'up' ? 'BUY' : 'SELL';
  else if (tD.direction === 'sideways' && tF.direction !== 'sideways') { bias = tF.direction === 'up' ? 'BUY' : 'SELL'; lean = true; }
  const dir = bias === 'BUY' ? 'up' : bias === 'SELL' ? 'down' : null;

  // Confidence = how clear the picture is (not how likely you are to make money).
  const reasons = [], against = [];
  let pts = 0;
  if (dir && !lean) { pts += 2; reasons.push(`Daily and 4-hour trends both point ${word(dir)}.`); }
  if (lean) { pts += 1; reasons.push(`The 4-hour trend is ${word(dir)}, but the daily is sideways, so this is only a lean.`); }
  if (!dir) against.push(`Daily trend is ${word(tD.direction)} and 4-hour is ${word(tF.direction)}: they disagree.`);
  const h1Agrees = dir && (dir === 'up' ? sO.bias.includes('bullish') : sO.bias.includes('bearish'));
  if (dir) (h1Agrees ? (pts += 1, reasons.push(`1-hour structure agrees: ${structWord(sO.bias)}.`)) : against.push(`1-hour structure does not agree yet: ${structWord(sO.bias)}.`));
  const h4Strong = dir && (dir === 'up' ? sF.bias === 'bullish' : sF.bias === 'bearish');
  if (h4Strong) { pts += 1; reasons.push(`4-hour swings are clean: ${structWord(sF.bias)}.`); }
  const emaOk = dir && tF.ema50 && (dir === 'up' ? price > tF.ema50 : price < tF.ema50);
  if (dir && tF.ema50) (emaOk ? (pts += 1, reasons.push(`Price is ${dir === 'up' ? 'above' : 'below'} the 4-hour EMA 50 (${n2(tF.ema50)}).`)) : against.push(`Price is on the wrong side of the 4-hour EMA 50 (${n2(tF.ema50)}).`));
  if (sF.bos) (sF.bos.dir === dir ? reasons.push(`Last 4-hour candle broke structure ${sF.bos.dir} through ${n2(sF.bos.level)}.`) : against.push(`Last 4-hour candle broke structure ${sF.bos.dir} through ${n2(sF.bos.level)}, against the bias.`));

  // News today (Zambia day).
  const mid = catMidnight(at);
  const newsToday = (NEWS._state.events || []).filter((e) => e.time >= mid && e.time < mid + DAY).map((e) => ({ title: e.title, currency: e.currency, time: e.time, cat: catHM(e.time) }));
  if (newsToday.length) { pts -= 1; against.push(`High-impact news today: ${newsToday.map((e) => `${e.title} ${e.cat}`).join(', ')}. Expect sudden spikes; no new trades 30 minutes either side.`); }
  const confidence = !dir ? 'none' : pts >= 4 && h1Agrees ? 'high' : pts >= 3 ? 'medium' : 'low';

  // Zones and levels.
  const ev = S.evaluate({ daily: D, h4: F, entry: O, closedOnly: true, at: new Date(at * 1000), rules: strategy.rules || {} });
  const zones = dir ? signals.buildZones({ ...ev, bias: dir }, price, atrH1) : [];
  const sr = A.supportResistance(F.slice(-150), { depth: 3, maxLevels: 10 }).levels;
  const supports = sr.filter((l) => l.price < price).sort((a, b) => b.price - a.price).slice(0, 2);
  const resistances = sr.filter((l) => l.price > price).sort((a, b) => a.price - b.price).slice(0, 2);

  // Asian range (01:00-10:00 CAT) and, later in the day, the London range (10:00-15:00 CAT).
  const rangeOf = (from, to) => {
    const xs = O.filter((b) => b.time >= mid + from * H && b.time + H <= Math.min(mid + to * H, at));
    if (!xs.length) return null;
    const hi = Math.max(...xs.map((b) => b.high)), lo = Math.min(...xs.map((b) => b.low));
    return { high: A.round(hi), low: A.round(lo), size: A.round(hi - lo), vsAtr: A.round((hi - lo) / atrD, 2) };
  };
  const asian = rangeOf(1, 10);
  const london = at >= mid + 15 * H ? rangeOf(10, 15) : null;

  // Invalidation: the swing that would break the 4-hour structure.
  const inval = dir === 'up' ? sF.lastLow?.price : dir === 'down' ? sF.lastHigh?.price : null;
  const zone = zones[0] || null;
  const zoneDistAtr = zone ? A.round(zone.distance / atrH1, 1) : null;

  // Trigger plan for the nearest zone, in the strategy's own terms.
  let trigger = null;
  if (zone) {
    const up = dir === 'up';
    const edge = up ? zone.low : zone.high;
    const stopDist = Math.max(strategy.rules?.atrMult ? strategy.rules.atrMult * atrH1 : 1.5 * atrH1, Math.abs(((zone.low + zone.high) / 2) - edge) + 0.3 * atrH1);
    const entry = (zone.low + zone.high) / 2;
    const stop = up ? entry - stopDist : entry + stopDist;
    const nextLvl = up ? resistances.find((l) => l.price > entry + 2 * stopDist) : supports.find((l) => l.price < entry - 2 * stopDist);
    const target = nextLvl ? nextLvl.price : up ? entry + 2 * stopDist : entry - 2 * stopDist;
    trigger = { zoneLow: zone.low, zoneHigh: zone.high, reasons: zone.reasons, entry: A.round(entry), stop: A.round(stop), target: A.round(target), stopDist: A.round(stopDist) };
  }

  let setupChance, setupText;
  if (!dir) { setupChance = 'unlikely'; setupText = 'Unlikely: the strategy only trades when the daily and 4-hour trends agree. A rest day is part of the plan.'; }
  else if (!zone) { setupChance = 'unlikely'; setupText = 'Unlikely for now: there is no zone with 2 or more reasons near price. Wait for the market to build one.'; }
  else if (zoneDistAtr <= 1) { setupChance = 'likely'; setupText = `Possible today: price is only ${usd(zone.distance)} from the zone (about ${zoneDistAtr} hourly ATR). Watch it during London and New York.`; }
  else if (zoneDistAtr <= 2.5) { setupChance = 'possible'; setupText = `Maybe: price needs to pull back ${usd(zone.distance)} (about ${zoneDistAtr} hourly ATR) to reach the zone. Gold's normal daily range is about ${usd(atrD)}, so it can happen.`; }
  else { setupChance = 'unlikely'; setupText = `Unlikely today: the zone is ${usd(zone.distance)} away, a big pullback. Do not chase price in the middle.`; }
  if (newsToday.length && setupChance !== 'unlikely') setupText += ' News today can make it happen faster, but also spike through zones: respect the news blackout.';

  const up = dir === 'up';
  const scenario = !dir
    ? `Daily and 4-hour disagree, so price may chop between ${supports[0] ? n2(supports[0].price) : 'support'} and ${resistances[0] ? n2(resistances[0].price) : 'resistance'}. Stay out and use today to practise or review your journal.`
    : zone
      ? `Main idea: ${up ? 'dips get bought' : 'rallies get sold'}. Ideally price ${up ? 'pulls back down' : 'bounces up'} into ${n2(zone.low)}–${n2(zone.high)}, a ${up ? 'bullish' : 'bearish'} H1 candle closes there, and price heads ${up ? 'up' : 'down'} toward ${trigger ? n2(trigger.target) : 'the next level'}. If price runs ${up ? 'up' : 'down'} without that pullback, do not chase it.`
      : `Main idea: ${up ? 'buy dips' : 'sell rallies'}, but no strong zone is close yet. Wait.`;
  const invalText = inval ? `A 4-hour close ${up ? 'below' : 'above'} ${n2(inval)} would break the 4-hour structure and cancel the ${up ? 'buy' : 'sell'} idea.` : null;

  let headline = !dir ? 'Stay out today: the trends disagree'
    : `${lean ? 'Lean ' : ''}${bias === 'BUY' ? 'BUY' : 'SELL'} bias, ${confidence} confidence`;

  // Your coach's NCI market structure: H1 condition + M15 base (key level, recent high/low, ranges).
  let nci = null;
  if (m15 && m15.length > 200) {
    const M = closedBefore(m15, 900, at);
    const hx = NCI.analyse(O), mx = NCI.analyse(M);
    const hs = hx.st[O.length - 1], ms = mx.st[M.length - 1];
    if (hs && ms) {
      const agree = hs.trend === ms.trend;
      nci = {
        h1: { trend: hs.trend, kl: A.round(hs.kl), recent: A.round(hs.recent), range: hs.range ? { low: A.round(hs.range.low), high: A.round(hs.range.high) } : null },
        m15: { trend: ms.trend, kl: A.round(ms.kl), recent: A.round(ms.recent), brt: ms.brt ? A.round(ms.brt) : null, imb: ms.imb, range: ms.range ? { low: A.round(ms.range.low), high: A.round(ms.range.high) } : null, gap: ms.gap },
        agree,
        text: `NCI: H1 trend ${hs.trend} (KL ${n2(hs.kl)}, recent ${hs.trend === 'up' ? 'high' : 'low'} ${n2(hs.recent)}). M15 trend ${ms.trend} (KL ${n2(ms.kl)}, recent ${ms.trend === 'up' ? 'high' : 'low'} ${n2(ms.recent)}). `
          + (agree ? `They agree: look for ${ms.trend === 'up' ? 'buys' : 'sells'} at the M15 key level${ms.brt ? ` or the break & retest zone ${n2(ms.brt)}` : ''} with a valid Maru pattern.` : 'They disagree: the M15 cycle may be ending. NCI rule: wait for a new M15 trend that agrees with H1.')
          + (ms.range ? ` M15 is in a range ${n2(ms.range.low)}–${n2(ms.range.high)}: skip it and wait for a valid breakout.` : ''),
      };
    }
  }
  // When your live strategy is an NCI one, the briefing's bias, zone and invalidation follow the NCI rules.
  let ov = {};
  if (strategy.type === 'nci' && nci) {
    const base = strategy.base === '1h' ? nci.h1 : nci.m15;
    const htfTrend = strategy.base === '1h' ? tF.direction : nci.h1.trend;
    const ok = base.trend === htfTrend || (strategy.base === '1h' && htfTrend === 'sideways');
    bias = ok ? (base.trend === 'up' ? 'BUY' : 'SELL') : 'STAY_OUT';
    headline = ok ? `${bias} bias (NCI: ${strategy.base === '1h' ? 'H4 and H1' : 'H1 and M15'} agree)${base.range ? ', but in a range now' : ''}` : 'Stay out: NCI timeframes disagree (wait for a new trend)';
    reasons.unshift(nci.text);
    const nd = bias === 'BUY' ? 'up' : bias === 'SELL' ? 'down' : null;
    if (nd) {
      const pad = 0.35 * atrH1 * (strategy.base === '1h' ? 1 : 0.5);
      const zl = nd === 'up' ? base.kl : base.kl - pad, zh = nd === 'up' ? base.kl + pad : base.kl;
      const entryN = (zl + zh) / 2, stopN = nd === 'up' ? zl - 0.15 * atrH1 : zh + 0.15 * atrH1;
      const sd = Math.abs(entryN - stopN);
      const tgt = base.recent;
      const z = { low: A.round(zl), high: A.round(zh), reasons: ['NCI key level'], strength: 2, distance: A.round(Math.abs(price - entryN)) };
      const zd = A.round(z.distance / atrH1, 1);
      ov = {
        dir: nd, zones: [z],
        trigger: { zoneLow: z.low, zoneHigh: z.high, reasons: z.reasons, entry: A.round(entryN), stop: A.round(stopN), target: A.round(tgt), stopDist: A.round(sd) },
        invalidation: A.round(base.kl),
        invalText: `A valid ${nd === 'up' ? 'bearish' : 'bullish'} breakout (Maru pattern closing ${nd === 'up' ? 'below' : 'above'}) of the ${strategy.base === '1h' ? 'H1' : 'M15'} key level ${n2(base.kl)} would change the trend.`,
        scenario: `NCI plan: ${nd === 'up' ? 'buy' : 'sell'} only. Wait for a pullback into the key level ${n2(z.low)}–${n2(z.high)}${nci.m15.brt ? ` or the break & retest zone ${n2(nci.m15.brt)}` : ''}, then a valid ${nd === 'up' ? 'bullish' : 'bearish'} pattern (two Maru, big Maru + small candle, or price action confirmation). Stop beyond the pullback, take profit at the recent ${nd === 'up' ? 'high' : 'low'} ${n2(tgt)}, only if reward:risk is at least 2.`,
        setupChance: base.range ? 'unlikely' : zd <= 1.5 ? 'possible' : 'unlikely',
        setupText: base.range ? 'Not now: price is in a range. NCI rule: skip ranges and wait for a valid breakout.' : zd <= 1.5 ? `Possible: price is ${usd(z.distance)} from the key level.` : `Unlikely soon: the key level is ${usd(z.distance)} away. Do not chase.`,
      };
    } else ov = { dir: null, zones: [], trigger: null, invalidation: null, invalText: null, scenario: 'NCI: the timeframes disagree, so the M15 cycle may be ending. Stay out and wait for a new M15 trend that agrees with H1.', setupChance: 'unlikely', setupText: 'Unlikely: wait for the timeframes to agree.' };
  }

  // BraveFx strategies: bias from H4 (or H1) market structure + 50 EMA, zones = trend line, channel, S/R.
  if (strategy.type === 'bravefx') {
    const BFX = require('./bravefx');
    const M = m15 && m15.length > 200 ? closedBefore(m15, 900, at) : null;
    const bars = strategy.base === '15min' ? M : O;
    const ev = bars ? BFX.evaluate({ daily: D, h4: F, h1: O, m15: M }, bars.length - 1, strategy.rules) : null;
    if (ev) {
      const htf = strategy.base === '15min' ? 'H1' : 'H4', tfn = strategy.base === '15min' ? 'M15' : 'H1';
      const nd = ev.bias;
      const zs = ev.nciZones.sort((a, b) => a.distance - b.distance).slice(0, 3);
      reasons.unshift(`BraveFx: ${htf} structure ${ev.bfx.htfTrend}${ev.ema50 ? `, ${htf} 50 EMA ${n2(ev.ema50)}` : ''}; ${tfn} structure ${ev.bfx.baseTrend}.${ev.bfx.trendline ? ` Trend line with ${ev.bfx.trendline.touches} touches now at ${n2(ev.bfx.trendline.value)}${ev.bfx.trendline.channel ? `, channel other side ${n2(ev.bfx.trendline.channel)}` : ''}.` : ''}`);
      bias = nd ? (nd === 'up' ? 'BUY' : 'SELL') : 'STAY_OUT';
      headline = nd ? `${bias} bias (BraveFx: ${htf} ${nd === 'up' ? 'HH + HL above' : 'LH + LL below'} the 50 EMA)` : `Stay out: no clear ${htf} trend (BraveFx: if it is confusing, stay out)`;
      const z = zs[0];
      ov = nd ? {
        dir: nd, zones: zs,
        trigger: z ? { zoneLow: z.low, zoneHigh: z.high, reasons: z.reasons, entry: A.round((z.low + z.high) / 2), stop: A.round(nd === 'up' ? z.low - 0.3 * atrH1 : z.high + 0.3 * atrH1), target: ev.plan.target, stopDist: A.round(Math.abs((z.high - z.low) / 2) + 0.3 * atrH1) } : null,
        invalidation: null,
        invalText: `A ${htf} close that breaks the last ${nd === 'up' ? 'higher low' : 'lower high'} would end the ${nd === 'up' ? 'up' : 'down'}trend.`,
        scenario: `BraveFx plan: ${nd === 'up' ? 'buy' : 'sell'} only. Wait for price to come back to ${z ? `${z.reasons[0]} ${n2(z.low)}–${n2(z.high)}` : 'a trend line or level'} and print a ${nd === 'up' ? 'bullish' : 'bearish'} reversal candle (${nd === 'up' ? 'hammer, engulfing, tweezer bottoms' : 'shooting star, engulfing, tweezer tops'}), or for a clear breakout close out of a flag/triangle/rectangle. Stop beyond the line or pattern; target the next level or last swing.`,
        setupChance: z && z.distance <= 1.5 * atrH1 ? 'possible' : 'unlikely',
        setupText: z ? (z.distance <= 1.5 * atrH1 ? `Possible: price is ${usd(z.distance)} from ${z.reasons[0]}.` : `Unlikely soon: nearest zone is ${usd(z.distance)} away. Do not chase.`) : 'No line or level close to price yet.',
      } : { dir: null, zones: [], trigger: null, invalidation: null, invalText: null, scenario: `BraveFx: the ${htf} market structure is not clearly trending. Stay out until it makes HH + HL or LH + LL.`, setupChance: 'unlikely', setupText: 'Unlikely: wait for a clear trend.' };
    }
  }

  const tfTable = timeframeTable({ '5min': m5, '15min': m15 || [], '30min': md.aggregate(m15 || [], 1800), '1h': h1, '4h': h4, '1day': d1, '1week': md.weekly(d1) }, at, strategy, opts);

  return {
    nci, timeframes: tfTable.rows, followText: tfTable.followText,
    price: A.round(price), atrH1: A.round(atrH1), atrD: A.round(atrD), bias, lean, dir, confidence, headline, reasons, against,
    trends: {
      d1: { dir: tD.direction, structure: sD.bias, bos: sD.bos },
      h4: { dir: tF.direction, structure: sF.bias, bos: sF.bos, ema50: A.round(tF.ema50 || 0), lastHigh: sF.lastHigh?.price ?? null, lastLow: sF.lastLow?.price ?? null },
      h1: { dir: tO.direction, structure: sO.bias, bos: sO.bos },
    },
    zones, trigger, supports: supports.map((l) => ({ price: l.price, touches: l.touches })), resistances: resistances.map((l) => ({ price: l.price, touches: l.touches })),
    invalidation: inval ? A.round(inval) : null, invalText, scenario, asian, london, news: newsToday, newsAvailable: !!NEWS._state.ok,
    setupChance, setupText, strategy: { id: strategy.id, name: strategy.name },
    ...ov,
  };
}

function texts(b, kind) {
  const d = b;
  const t = d.trends;
  const lines = [];
  lines.push(`${kind === 'newyork' ? 'New York update' : 'Morning briefing'}: gold ${n2(d.price)}. ${d.headline}.`);
  lines.push(`Trends: daily ${word(t.d1.dir)}, 4-hour ${word(t.h4.dir)}, 1-hour ${word(t.h1.dir)}. 4-hour structure: ${structWord(t.h4.structure)}.`);
  if (d.followText) lines.push(d.followText);
  const tfLine = (d.timeframes || []).filter((r) => r.dir).map((r) => `${r.follow ? '⭐' : ''}${r.label} ${word(r.nci || r.dir)}`).join(' · ');
  const telegram = [
    `📋 GOLD ${kind === 'newyork' ? 'NEW YORK UPDATE' : 'MORNING BRIEFING'} (${catHM(d.at)} CAT)`,
    `Price ${n2(d.price)} · ${d.headline}`,
    tfLine ? `Trends: ${tfLine}` : `D1 ${word(t.d1.dir)} · H4 ${word(t.h4.dir)} (${t.h4.structure}) · H1 ${word(t.h1.dir)}`,
    d.followText ? `⭐ ${d.followText}` : null,
    ...(d.reasons.length ? ['Why: ' + d.reasons.join(' ')] : []),
    ...(d.against.length ? ['Against: ' + d.against.join(' ')] : []),
    d.trigger ? `Zone: ${n2(d.trigger.zoneLow)}–${n2(d.trigger.zoneHigh)} → wait for an H1 ${d.bias === 'BUY' ? 'bullish' : 'bearish'} close there. Plan ≈ ${d.bias} ${n2(d.trigger.entry)}, SL ${n2(d.trigger.stop)}, TP ${n2(d.trigger.target)}` : null,
    d.invalText ? `Invalid if: ${d.invalText}` : null,
    d.nci ? d.nci.text : null,
    d.asian ? `Asian range: ${n2(d.asian.low)}–${n2(d.asian.high)} ($${n2(d.asian.size)})` : null,
    d.news.length ? `News: ${d.news.map((e) => `${e.title} ${e.cat}`).join(' · ')}` : (d.newsAvailable ? 'News: no high-impact USD news today' : 'News: calendar unavailable, check Forex Factory'),
    `Setup today: ${d.setupText}`,
    'Education only, no guarantee. Follow your rules and risk.',
  ].filter(Boolean).join('\n');
  const voice = [
    `${kind === 'newyork' ? 'New York update' : 'Good morning. Here is your gold briefing'}. Gold is at ${Math.round(d.price)}.`,
    `The daily trend is ${word(t.d1.dir)}, the four hour trend is ${word(t.h4.dir)}, and the one hour trend is ${word(t.h1.dir)}.`,
    d.followText ? d.followText.replace(/\bM(\d+)\b/g, '$1 minute').replace(/\bH(\d)\b/g, '$1 hour').replace(/\bD1\b/g, 'daily').replace(/\bW1\b/g, 'weekly') : '',
    d.dir ? `So today we look to ${d.bias === 'BUY' ? 'buy' : 'sell'} only, with ${d.confidence} confidence.` : 'They disagree, so the plan today is to stay out.',
    d.trigger ? `The zone to watch is ${Math.round(d.trigger.zoneLow)} to ${Math.round(d.trigger.zoneHigh)}. Wait for a one hour candle to close ${d.bias === 'BUY' ? 'bullish' : 'bearish'} there.` : '',
    d.invalidation ? `The idea is cancelled if a four hour candle closes ${d.dir === 'up' ? 'below' : 'above'} ${Math.round(d.invalidation)}.` : '',
    d.news.length ? `Careful: high impact news at ${d.news.map((e) => e.cat).join(' and ')} Zambia time.` : '',
    d.setupText,
    'Remember, this is a plan, not a promise. Follow your rules.',
  ].filter(Boolean).join(' ');
  return { summary: lines.join(' '), telegram, voice };
}

async function build({ kind = 'london', at = Math.floor(Date.now() / 1000), deliver = true, backfill = false } = {}) {
  const [d1, h4, h1, m15] = await Promise.all(['1day', '4h', '1h', '15min'].map((i) => md.getCandles(i)));
  const m5 = h1.demo ? { candles: [] } : await md.getCandles('5min').catch(() => ({ candles: [] }));
  const strategy = LAB.byId(await store.getSetting('strategy', 'gtp'));
  const acct = await ACCOUNT.current().catch(() => ({}));
  const data = analyse({ d1: d1.candles, h4: h4.candles, h1: h1.candles, m15: m15.candles, m5: m5.demo ? [] : m5.candles }, at, strategy, { aggressive: !!acct.aggressive });
  if (!data) throw new Error('Not enough history for a briefing');
  data.at = at; data.demo = !!h1.demo; data.source = h1.source;
  Object.assign(data, texts({ ...data, at }, kind));
  const doc = await store.addBriefing({ kind, day: catDay(at), at, bias: data.bias, data, backfill });
  if (deliver) {
    const c = await cfg();
    if (c.telegram) notify.telegram(data.telegram + (data.demo ? '\n(DEMO DATA)' : ''));
    if (ioRef) ioRef.emit('briefing', { id: String(doc._id), kind, headline: data.headline, summary: data.summary, voice: data.voice });
  }
  return doc;
}

// ---------- grading ----------
// After the day: did price go the way the briefing expected?
function gradeOne(b, { d1, h4, h1 }, strategy) {
  const d = b.data;
  const mid = catMidnight(b.at);
  const end = mid + 23 * H; // up to 23:00 CAT
  const bars = h1.filter((x) => x.time >= b.at - (b.at % H) && x.time + H <= end);
  if (bars.length < 6) return null;
  const start = d.price;
  const close = bars.at(-1).close;
  const hi = Math.max(...bars.map((x) => x.high)), lo = Math.min(...bars.map((x) => x.low));
  const thr = 0.25 * d.atrD;
  const up = d.dir === 'up';
  const move = A.round(close - start);
  const zone = d.zones[0];
  const touched = zone ? bars.some((x) => x.low <= zone.high && x.high >= zone.low) : false;
  const invalidated = d.invalidation ? bars.some((x) => (up ? x.close < d.invalidation : x.close > d.invalidation)) : false;
  // Did the strategy actually give a valid setup in the bias direction that day?
  const idx = h1.findIndex((x) => x.time === bars[0].time);
  let setup = null;
  if (idx >= 0 && d.dir) {
    const fn = LAB.evaluator(strategy, { daily: d1, h4, h1 });
    for (let i = idx; i < idx + bars.length; i++) {
      const ev = fn(i);
      if (ev && ev.checks.filter((k) => k.id !== 'size').every((k) => k.pass) && ev.plan.direction === d.bias) { setup = { time: h1[i].time + H, entry: ev.plan.entry }; break; }
    }
  }
  let result, lesson;
  if (!d.dir) {
    if (Math.abs(move) < 0.35 * d.atrD) { result = 'right'; lesson = `Staying out was fine: gold ended only $${n2(Math.abs(move))} from the briefing price, a choppy day.`; }
    else { result = 'missed'; lesson = `Gold moved $${n2(Math.abs(move))} ${move > 0 ? 'up' : 'down'}. Staying out still followed the rules: mixed trends often fool traders, and there will be clearer days.`; }
  } else {
    const fav = up ? move : -move;
    if (invalidated) { result = 'wrong'; lesson = `Price closed ${up ? 'below' : 'above'} the invalidation level ${n2(d.invalidation)}. That is exactly why the stop and the invalidation exist: the idea was wrong and a small loss beats hoping.`; }
    else if (fav >= thr) { result = 'right'; lesson = `Gold moved $${n2(Math.abs(move))} in the expected direction.${touched ? ' Price did visit the zone first, as the plan expected.' : ' But it did not pull back into the zone, so a disciplined trader had no entry. Not chasing is still correct.'}`; }
    else if (fav <= -thr) { result = 'wrong'; lesson = `Gold moved $${n2(Math.abs(move))} against the bias. The higher-timeframe read was not enough on its own: this is why the strategy waits for the zone and the entry candle.`; }
    else { result = 'flat'; lesson = `Gold ended within $${n2(thr)} of the briefing price: no real move either way.`; }
  }
  return {
    result, lesson, gradedAt: Math.floor(Date.now() / 1000), close: A.round(close), move, high: A.round(hi), low: A.round(lo),
    zoneTouched: touched, invalidated, setup, until: bars.at(-1).time + H,
  };
}

async function gradePending() {
  const now = Math.floor(Date.now() / 1000);
  const list = (await store.listBriefings(120)).filter((b) => !b.grade && now >= catMidnight(b.at) + 23 * H + 1800);
  if (!list.length) return 0;
  const [d1, h4, h1] = await Promise.all(['1day', '4h', '1h'].map((i) => md.getCandles(i)));
  const strategy = LAB.byId(await store.getSetting('strategy', 'gtp'));
  let n = 0;
  for (const b of list) {
    const g = gradeOne(b, { d1: d1.candles, h4: h4.candles, h1: h1.candles }, strategy);
    if (g) { await store.updateBriefing(b._id, { grade: g }); n++; }
  }
  return n;
}

// Fill in briefings for past weekdays so the history has examples from day one.
async function backfill(days = 10) {
  const now = Math.floor(Date.now() / 1000);
  const have = new Set((await store.listBriefings(400)).filter((b) => b.kind === 'london').map((b) => b.day));
  const [hm, mm] = (await cfg()).time.split(':').map(Number);
  let made = 0;
  for (let k = 1; k <= days + 6 && made < days; k++) { // most recent weekdays first
    const mid = catMidnight(now) - k * DAY;
    const wd = weekday(mid + 12 * H);
    if (wd === 0 || wd === 6) continue;
    const day = catDay(mid + 12 * H);
    if (have.has(day)) continue;
    try { await build({ kind: 'london', at: mid + hm * H + mm * 60, deliver: false, backfill: true }); made++; } catch { /* not enough history */ }
  }
  await gradePending();
  return made;
}

// Scheduler: called every minute.
async function tick() {
  const c = await cfg();
  const now = Math.floor(Date.now() / 1000);
  await gradePending().catch((e) => console.warn('[briefing] grade', e.message));
  if (!c.on) return;
  const wd = weekday(now);
  if (wd === 0 || wd === 6) return; // weekends: market closed
  const mid = catMidnight(now);
  const today = (await store.listBriefings(10)).filter((b) => b.day === catDay(now));
  const due = (hm, kind, lateHours) => {
    const [h, m] = hm.split(':').map(Number);
    const t = mid + h * H + m * 60;
    return now >= t && now < t + lateHours * H && !today.some((b) => b.kind === kind);
  };
  if (due(c.time, 'london', 4)) await build({ kind: 'london' });
  if (c.nyOn && due(c.nyTime, 'newyork', 3)) await build({ kind: 'newyork' });
}

function stats(list) {
  const graded = list.filter((b) => b.grade && b.kind !== 'newyork');
  const count = (r) => graded.filter((b) => b.grade.result === r).length;
  const directional = graded.filter((b) => b.bias !== 'STAY_OUT');
  const right = directional.filter((b) => b.grade.result === 'right').length;
  return {
    graded: graded.length, right: count('right'), wrong: count('wrong'), flat: count('flat'), missed: count('missed'),
    directional: directional.length, directionalRightPct: directional.length ? Math.round((right / directional.length) * 100) : null,
    setups: graded.filter((b) => b.grade.setup).length,
  };
}

function start(io) {
  ioRef = io;
  const run = () => tick().catch((e) => console.warn('[briefing]', e.message));
  setTimeout(run, 20e3);
  setInterval(run, 60e3);
}

module.exports = { cfg, saveCfg, build, gradePending, backfill, tick, stats, start, analyse, gradeOne };
