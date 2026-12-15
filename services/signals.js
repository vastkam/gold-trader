// Live signal engine and trade manager.
//
// Signals: the Gold Trend Pullback rules are checked when each H1 candle CLOSES, using only closed data,
// so a signal never "repaints". Between closes, live ticks update the status (get ready / enter now / missed).
// Trade manager: for every open journal trade it watches live price and tells you when to move the stop
// to break-even, trail it, take profit, or exit early. Your broker's stop loss and take profit orders are
// still the real protection: always place them on the broker as soon as you enter.
const md = require('./marketData');
const A = require('./analysis');
const B = require('./backtest');
const store = require('./store');
const notify = require('./notify');
const LAB = require('./lab');
const ACC = require('./account');
const S = require('./strategy');
const { evalM15, lastClosed } = require('./m15');
const NEWS = require('./news');

const H = 3600;
const n2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
const catTime = (t) => new Date((t + 7200) * 1000).toISOString().slice(11, 16);

const st = {
  status: 'STARTING', headline: 'Starting the signal engine…', detail: '', price: null, bias: null, atr: null,
  signal: null, zones: [], checks: [], lastBarTime: null, nextClose: null, guard: null, source: null, demo: false,
  log: [], trades: [],
};
let io = null;
let acct = null; // account settings + effective risk (see services/account.js)
const guardOpts = () => ({ maxTrades: acct ? acct.maxTrades : 2, maxLosses: 2 });
const tfSecs = () => (st.entryTf === 'M15' ? 900 : H);
let ctx = null; // latest candles + evaluation
const alerted = new Set();

function log(evt) {
  st.log.unshift({ at: Math.floor(Date.now() / 1000), ...evt });
  st.log = st.log.slice(0, 60);
}
function emit(name, payload) { if (io) io.emit(name, payload); }

function isWeekend(now) {
  const d = new Date((now + 7200) * 1000); // CAT
  const day = d.getUTCDay(), h = d.getUTCHours();
  return day === 6 || (day === 0 && h < 23) || (day === 5 && h >= 24);
}

// Zones in the bias direction: clusters of levels near price that would make a valid pullback.
function buildZones(ev, price, atr) {
  if (!ev.bias) return [];
  const up = ev.bias === 'up';
  const cand = [];
  [...ev.levels, ...ev.entryLevels].forEach((l) => cand.push({ price: l.price, label: `S/R ${l.touches}x` }));
  if (ev.pivots) ['P', 'S1', 'S2', 'R1', 'R2'].forEach((k) => cand.push({ price: ev.pivots[k], label: `pivot ${k}` }));
  if (ev.fib) {
    const f = (r) => ev.fib.levels.find((x) => x.ratio === r).price;
    cand.push({ price: f(0.382), label: 'Fib 38.2%' }, { price: f(0.5), label: 'Fib 50%' }, { price: f(0.618), label: 'Fib 61.8%' });
  }
  if (ev.ema50) cand.push({ price: ev.ema50, label: 'EMA 50' });
  const side = cand.filter((c) => (up ? c.price <= price + 0.25 * atr : c.price >= price - 0.25 * atr) && Math.abs(c.price - price) <= 5 * atr)
    .sort((a, b) => a.price - b.price);
  const clusters = [];
  side.forEach((c) => {
    const cl = clusters.find((k) => Math.abs(k.mid - c.price) <= 0.75 * atr);
    if (cl) { cl.items.push(c); cl.low = Math.min(cl.low, c.price); cl.high = Math.max(cl.high, c.price); cl.mid = (cl.low + cl.high) / 2; }
    else clusters.push({ low: c.price, high: c.price, mid: c.price, items: [c] });
  });
  const uniq = (xs) => [...new Set(xs.map((x) => x.label.replace(/ \d+x$/, '')))];
  return clusters
    .map((k) => ({ low: +n2(k.low), high: +n2(k.high), reasons: k.items.map((x) => x.label), strength: uniq(k.items).length, distance: +n2(Math.abs(k.mid - price)) }))
    .filter((k) => k.strength >= 2)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 3);
}

function sizing(stopDist) {
  if (!acct || !stopDist) return null;
  return S.positionSize({ balance: acct.balance, riskPct: acct.riskPct, stopDistance: stopDist, account: acct.type });
}

// Is the base data fresh? A frozen feed (provider down, free credits used up) must never look like
// "the market gave no setup". Gold pauses daily 00:00-01:00 CAT and at weekends, so those hours are allowed.
function dataFreshness(feed, step, now) {
  const last = feed.candles.at(-1)?.time || 0;
  const catH = new Date((now + 7200) * 1000).getUTCHours();
  const quietHour = catH < 2; // daily break + first hour after it
  const ageMin = Math.round((now - (last + step)) / 60);
  const tooOld = !isWeekend(now) && !quietHour && now - last > 3 * step + 600;
  if (feed.demo && md.providerName() === 'demo') return { ok: true, detail: 'Demo practice data (chosen in settings): not real prices', lastCandle: last, ageMin, stale: false, demo: true, chosen: true };
  const ok = !feed.demo && !feed.stale && !tooOld;
  const detail = feed.demo ? 'Using DEMO practice data: the real price feed is not working'
    : feed.stale || tooOld ? `Prices stopped updating: newest candle closed ${ageMin} min ago${feed.warning ? ` (${feed.warning})` : ''}`
    : `${feed.source}, newest candle ${catTime(last)} CAT`;
  return { ok, detail, lastCandle: last, ageMin, stale: !!feed.stale || tooOld, demo: !!feed.demo };
}

// If one timeframe fell back to demo data while the others are real (for example Yahoo refused one download),
// the trends compare real prices with made-up ones and almost never agree. Treat that as a feed problem too.
function mixedFeeds(fresh, feeds) {
  if (md.providerName() === 'demo') return fresh;
  const bad = Object.entries(feeds).filter(([, f]) => f && f.demo).map(([k]) => k);
  if (!bad.length) return fresh;
  return { ...fresh, ok: false, demo: true, demoTfs: bad, detail: `${bad.join(', ')} candles are DEMO practice data because ${md.providerName() === 'yahoo' ? 'Yahoo' : 'the data provider'} did not answer${fresh.demo ? '' : '. The other timeframes are real, so the trends were comparing real and made-up prices'}` };
}

async function loadContext(force = false) {
  const strategy = LAB.byId(await store.getSetting('strategy', 'gtp'));
  const a = acct || await ACC.current();
  const nciM15 = (strategy.type === 'nci' || strategy.type === 'bravefx') && strategy.base === '15min';
  const useM15 = nciM15 || (a.aggressive && (strategy.type || 'pullback') === 'pullback');
  const [d1, h4, h1, m15] = await Promise.all([
    md.getCandles('1day'), md.getCandles('4h'), md.getCandles('1h', { force: force && !useM15 }),
    useM15 ? md.getCandles('15min', { force }) : null,
  ]);
  const cx = { daily: d1.candles, h4: h4.candles, h1: h1.candles };
  const fn = useM15
    ? (nciM15 ? LAB.evaluator(strategy, { ...cx, m15: m15.candles }) : (k) => evalM15({ ...cx, m15: m15.candles }, k, strategy.rules, { balance: a.balance, riskPct: a.riskPct }))
    : LAB.evaluator(strategy, cx);
  return { strategy, useM15, d1, h4, h1, m15, fn, base: useM15 ? m15 : h1, step: useM15 ? 900 : H };
}

// Runs on start and whenever a new entry candle has closed (H1 in normal mode, M15 in aggressive mode).
async function evaluate(force = false) {
  acct = await ACC.current();
  const strategy = LAB.byId(await store.getSetting('strategy', 'gtp'));
  // Aggressive mode uses M15 entry candles for pullback strategies. The London breakout stays on H1.
  // NCI on M15 always uses M15 candles; the classic pullback switches to M15 entries in aggressive mode.
  const nciM15 = (strategy.type === 'nci' || strategy.type === 'bravefx') && strategy.base === '15min';
  const useM15 = nciM15 || (acct.aggressive && (strategy.type || 'pullback') === 'pullback');
  const [d1, h4, h1, m15] = await Promise.all([
    md.getCandles('1day'), md.getCandles('4h'), md.getCandles('1h', { force: force && !useM15 }),
    useM15 ? md.getCandles('15min', { force }) : null,
  ]);
  const c = h1.candles;
  const now = Math.floor(Date.now() / 1000);
  const closedIdx = c.at(-1).time + H <= now ? c.length - 1 : c.length - 2;
  let ev, bar;
  const cx = { daily: d1.candles, h4: h4.candles, h1: c };
  if (useM15) {
    const m = m15.candles;
    const k = lastClosed(m, now, 900);
    bar = m[k];
    ev = nciM15 ? LAB.evaluator(strategy, { ...cx, m15: m })(k) : evalM15({ ...cx, m15: m }, k, strategy.rules, { balance: acct.balance, riskPct: acct.riskPct });
  } else {
    bar = c[closedIdx];
    ev = LAB.evaluator(strategy, cx)(closedIdx);
  }
  if (!ev || !bar) return;
  st.entryTf = useM15 ? 'M15' : 'H1';
  const step = tfSecs();
  st.strategy = { id: strategy.id, name: strategy.name, short: strategy.short, type: strategy.type || 'pullback' };
  st.account = acct;
  const isNewBar = st.lastBarTime !== bar.time;
  const isNewH1 = st.lastH1Time !== c[closedIdx].time;
  st.lastBarTime = bar.time;
  st.lastH1Time = c[closedIdx].time;
  st.nextClose = bar.time + 2 * step;
  st.source = h1.source; st.demo = !!h1.demo;
  st.bias = ev.bias; st.atr = ev.atr;
  st.checks = ev.checks.filter((k) => k.id !== 'size');
  const nw = NEWS.check(now);
  st.news = nw;
  st.checks.push({ id: 'news', label: 'No high-impact USD news within 30 minutes', pass: !nw.blocked, detail: nw.detail });
  const fresh = mixedFeeds(dataFreshness(useM15 ? m15 : h1, step, now), { D1: d1, H4: h4, H1: h1, M15: m15 });
  st.data = fresh;
  st.checks.push({ id: 'data', label: 'Fresh prices from the data feed', pass: fresh.ok, detail: fresh.detail });
  if (!fresh.ok && !isWeekend(now) && md.providerName() !== 'demo' && st.dataWarned !== fresh.lastCandle) st.dataWarned = fresh.lastCandle, log({ kind: 'warn', title: 'Price feed problem', text: fresh.detail });
  st.zones = ev.nciZones ? ev.nciZones.sort((a, b) => a.distance - b.distance).slice(0, 3) : strategy.type === 'breakout'
    ? (ev.range ? [{ low: +n2(ev.range.high), high: +n2(ev.range.high + 0.1 * ev.atr), reasons: ['Asian range high: a close above = buy breakout'], strength: 2, distance: +n2(Math.abs(ev.range.high - (st.price || bar.close))) },
      { low: +n2(ev.range.low - 0.1 * ev.atr), high: +n2(ev.range.low), reasons: ['Asian range low: a close below = sell breakout'], strength: 2, distance: +n2(Math.abs(ev.range.low - (st.price || bar.close))) }] : [])
    : buildZones(ev, st.price || bar.close, ev.atr);
  st.guard = await store.todayGuard(guardOpts());
  ctx = { d1, h4, h1, ev, closedIdx };

  if (isNewBar && st.checks.every((k) => k.pass)) {
    const p = ev.plan;
    const id = `${bar.time}-${p.direction}`;
    const tf = st.entryTf;
    st.signal = {
      id, direction: p.direction, entry: p.entry, stop: p.stop, target: p.target, rr: p.rr, stopDist: p.stopDist, atr: ev.atr, tf,
      confluences: ev.confluences, pattern: ev.pattern.name, barTime: bar.time,
      validUntil: bar.time + step + (tf === 'M15' ? 1800 : H), maxDrift: +n2((tf === 'M15' ? 0.25 : 0.4) * ev.atr),
      blocked: st.guard.blocked,
    };
    if (!alerted.has(id)) {
      alerted.add(id);
      const z = sizing(p.stopDist);
      log({ kind: 'signal', title: `${p.direction} signal (${tf})`, text: `${p.direction} ~${n2(p.entry)} · SL ${n2(p.stop)} · TP ${n2(p.target)} (1:${p.rr}) · ${z ? `${z.lots.toFixed(2)} ${z.unit} at ${acct.riskPct}%` : ''}${st.guard.blocked ? ' · BLOCKED: ' + st.guard.blocked : ''}` });
      emit('signal', { ...st.signal, sizing: z });
      if (!st.guard.blocked) notify.telegram(`🟡 GOLD ${p.direction} SIGNAL (${tf} close ${catTime(bar.time + step)} CAT)${acct.aggressive ? ' · AGGRESSIVE MODE' : ''}\nEntry ≈ ${n2(p.entry)}\nStop loss: ${n2(p.stop)}\nTake profit: ${n2(p.target)} (1:${p.rr})\nSize: ${z ? `${z.minLotFits ? z.lots.toFixed(2) : '0.01 (too big!)'} ${z.unit} = ${acct.riskPct}% risk of $${acct.balance}` : '—'}${acct.brake ? ' (brake on: 2%)' : ''}\nWhy: ${ev.confluences.join(', ')}; ${ev.pattern.name}\nSkip if price is more than $${st.signal.maxDrift} away. Education only.`);
    }
  }
  if (isNewH1) await manageOnClose();
  update();
}

// Status line, recomputed on every tick.
function update() {
  if (!ctx) return;
  const now = Math.floor(Date.now() / 1000);
  // Keep the news rule current between candle closes (the calendar refreshes hourly).
  const nwNow = NEWS.check(now);
  st.news = nwNow;
  const nk = st.checks.find((k) => k.id === 'news');
  if (nk) { nk.detail = nwNow.detail; if (nwNow.blocked) nk.pass = false; }
  const price = st.price ?? ctx.h1.candles.at(-1).close;
  const s = st.signal;
  const set = (status, headline, detail) => { st.status = status; st.headline = headline; st.detail = detail; };
  const tf = st.entryTf || 'H1';
  const nextClose = `Next ${tf} candle closes at ${catTime(st.nextClose)} CAT.`;
  if (isWeekend(now) && !(s && s.simulated && now < s.validUntil)) return set('CLOSED', 'Market closed for the weekend', 'Gold reopens Sunday night at about 24:00 Zambia time. Use the weekend for practice rounds and your weekly journal review.');
  if (st.guard?.open) {
    const t = st.trades[0];
    return set('IN_TRADE', t ? `In a ${t.direction} trade: ${t.r >= 0 ? '+' : ''}${t.r}R` : 'You have an open trade', t ? `${t.advice} One trade at a time, so no new signals until this one is closed.` : 'Follow the trade manager below.');
  }
  if (s && now < s.validUntil) {
    const up = s.direction === 'BUY';
    const drift = up ? price - s.entry : s.entry - price;
    if (s.blocked) return set('BLOCKED', `${s.direction} signal, but your daily rules block it`, s.blocked);
    const nw = NEWS.check(now);
    if (nw.blocked) return set('BLOCKED', `${s.direction} signal paused: high-impact news`, `${nw.detail}. Gold can jump $20+ in seconds on news and stops can be skipped. Wait.`);
    if ((up ? price <= s.stop : price >= s.stop)) return set('MISSED', 'Signal cancelled: price already hit the stop level', 'Do not enter. Wait for the next setup.');
    if (Math.abs(drift) <= s.maxDrift) {
      return set(up ? 'BUY_NOW' : 'SELL_NOW', `${s.direction} NOW around ${n2(price)}`,
        `Stop loss ${n2(s.stop)} · Take profit ${n2(s.target)} · Reward:risk 1:${s.rr}. Put the stop and target on your broker immediately. Valid until ${catTime(s.validUntil)} CAT or while price stays within $${n2(s.maxDrift)} of ${n2(s.entry)}.`);
    }
    if (drift > s.maxDrift) return set('MISSED', 'Price moved away: do not chase', `The ${s.direction.toLowerCase()} entry was around ${n2(s.entry)}. Price is now ${n2(price)}. Chasing worsens your reward:risk. If price comes back within $${n2(s.maxDrift)} before ${catTime(s.validUntil)} CAT, it is valid again.`);
    return set('WAIT', 'Price moved against the signal', `Wait. If it comes back near ${n2(s.entry)} before ${catTime(s.validUntil)} CAT, the signal is valid again.`);
  }
  const sess = st.checks.find((k) => k.id === 'session');
  if (st.data && !st.data.ok && md.providerName() !== 'demo') return set('DATA', st.data.demo ? 'Price feed down: using demo data, no real signals' : 'Price feed problem: no new candles, so no signals', `${st.data.detail}. The robot cannot get signals until fresh prices arrive. ${md.providerName() === 'twelvedata' ? "Twelve Data's free 800 daily credits may be used up (they reset at 02:00 Zambia time)." : 'Yahoo is a free, unofficial source and sometimes refuses servers; a free Twelve Data key (twelvedata.com) is more reliable.'} Open "Why no trade today?" below for details.`);
  if (st.guard?.blocked) return set('BLOCKED', 'Daily rules: no new trades', st.guard.blocked);
  if (!st.bias && st.strategy?.type === 'breakout') return set('NO_TRADE', 'No trade: the H4 trend is sideways', `The London breakout strategy only trades in the direction of a clear H4 trend. ${nextClose}`);
  if (st.strategy?.type === 'nci') {
    const htf = st.entryTf === 'M15' ? 'H1' : 'H4';
    const agree = ctx.ev.nci && ctx.ev.nci.htfTrend === st.bias;
    const uklOk = (st.strategy.rules?.zones || []).includes('ukl');
    if (!agree && uklOk) { /* unconfluence: the key level against the bigger trend is allowed, with a capped target */ }
    else if (!agree) return set('NO_TRADE', `No trade: ${htf} and ${st.entryTf || 'H1'} trends disagree`, `${htf} is ${ctx.ev.nci?.htfTrend}, ${st.entryTf} is ${st.bias}. NCI: the ${st.entryTf} cycle may be ending. Wait for a new trend that agrees with ${htf}. ${nextClose}`);
    if (ctx.ev.nci?.cycleDone) return set('WAIT', `Market cycle finished: wait for a new ${st.entryTf} trend`, `The ${st.entryTf} wave already reached the ${htf} ${ctx.ev.nci.cycleEnd.name} at ${n2(ctx.ev.nci.cycleEnd.price)}. Your coach's SOP: when the cycle has finished, wait for a new trend. ${nextClose}`);
    if (ctx.ev.nci?.range) return set('WAIT', `Range: wait for a valid breakout`, `Price is in a ${ctx.ev.nci.range.kind} range ${n2(ctx.ev.nci.range.low)}–${n2(ctx.ev.nci.range.high)}. NCI rule: skip ranges and wait for a valid breakout. ${nextClose}`);
  }
  if (st.strategy?.type === 'bravefx' && !st.bias) {
    const htf = st.entryTf === 'M15' ? 'H1' : 'H4', bf = ctx.ev.bfx || {};
    return set('NO_TRADE', `No trade: no clear ${htf} trend`, `${htf} market structure is ${bf.htfTrend === 'range' ? 'ranging (no HH+HL or LH+LL)' : `${bf.htfTrend} but price is on the wrong side of the 50 EMA`}. BraveFx: "if a chart makes you feel confused, stay out". Wait for a clear trend. ${nextClose}`);
  }
  if (!st.bias) return set('NO_TRADE', 'No trade today: the trends disagree', `D1 is ${ctx.ev.trends.daily.direction} and H4 is ${ctx.ev.trends.h4.direction}. The strategy only trades when both agree. ${nextClose}`);
  const word = st.bias === 'up' ? 'BUY' : 'SELL';
  const zone = st.zones[0];
  if (st.guard?.blocked) return set('BLOCKED', 'Daily rules: no new trades', st.guard.blocked);
  if (st.strategy?.type === 'breakout') {
    const r = ctx.ev.range;
    if (!r) return set('WAIT', 'Waiting for the Asian range to form', `The range is built from 01:00 to 10:00 CAT. From 10:00 to 15:00 a close outside it, in the H4 trend direction (${ctx.ev.trends.h4.direction}), is the signal. ${nextClose}`);
    return set(zone && zone.distance <= 1.5 * st.atr ? 'GET_READY' : 'WAIT', `Asian range ${n2(r.low)} – ${n2(r.high)}`,
      `Signal = the first H1 candle (closing 10:00-15:00 CAT) that closes ${ctx.ev.trends.h4.direction === 'down' ? `below ${n2(r.low)} (sell)` : ctx.ev.trends.h4.direction === 'up' ? `above ${n2(r.high)} (buy)` : 'outside the range, but the H4 trend is sideways so no trade'}. ${nextClose}`);
  }
  if (zone && zone.distance <= 1.5 * st.atr) {
    return set('GET_READY', `Get ready to ${word}: price is near a ${zone.strength}-reason zone`,
      `Zone ${n2(zone.low)}–${n2(zone.high)} (${zone.reasons.join(', ')}). Wait for an ${tf} candle to CLOSE ${st.strategy?.type === 'bravefx' ? `with a ${st.bias === 'up' ? 'bullish' : 'bearish'} reversal candle (${st.bias === 'up' ? 'hammer, bullish engulfing, tweezer bottoms, three inside up' : 'shooting star, bearish engulfing, tweezer tops, three inside down'}) at the line/level, or a clear breakout close` : st.strategy?.type === 'nci' ? `with a valid ${st.bias === 'up' ? 'bullish' : 'bearish'} NCI pattern (two Maru, big Maru + small candle, or price action confirmation)` : st.bias === 'up' ? 'bullish (green engulfing, hammer, or strong close)' : 'bearish (red engulfing, shooting star, or strong close)'} in or near this zone. ${nextClose}${sess && !sess.pass ? ' Note: outside London/New York hours right now.' : ''}`);
  }
  return set('WAIT', `Bias: ${word}S only. Waiting for a pullback`,
    zone ? `Watch zone ${n2(zone.low)}–${n2(zone.high)} (${zone.reasons.join(', ')}), $${n2(zone.distance)} away. Set a price alert there on your broker app. ${nextClose}` : `No strong zone near price yet. ${nextClose}`);
}

// ---------- trade manager ----------
// When the MT5 robot opened the trade (t.eaTicket), `cmd` is also sent to it: MOVE_SL or CLOSE.
let commandHook = null;
async function manageAlert(t, kind, level, title, text, once = true, cmd = null) {
  const key = `${t._id}:${kind}`;
  if (once && alerted.has(key)) return;
  alerted.add(key);
  if (cmd && t.eaTicket && commandHook) {
    try { await commandHook(t, cmd); text += ' The MT5 robot will do this for you.'; } catch (e) { console.warn('[signals] robot command', e.message); }
  }
  const payload = { tradeId: String(t._id), kind, level, title, text, price: st.price };
  log({ kind: 'manage', title, text });
  emit('manage', payload);
  notify.telegram(`${level === 'exit' ? '🔴' : level === 'action' ? '🟢' : 'ℹ️'} GOLD ${t.direction} ${n2(t.entry)}: ${title}\n${text}`);
}

function tradeView(t, price) {
  const up = t.direction === 'BUY';
  const risk = Math.abs(t.entry - (t.initialStop ?? t.stop));
  const move = up ? price - t.entry : t.entry - price;
  const r = risk ? move / risk : 0;
  const atBE = up ? t.stop >= t.entry : t.stop <= t.entry;
  let advice;
  if (up ? price <= t.stop : price >= t.stop) advice = 'Stop level reached: the trade should be closed.';
  else if (up ? price >= t.target : price <= t.target) advice = 'Target reached: take profit.';
  else if (r >= 1 && !atBE) advice = `Move your stop to break-even (${n2(t.entry)}).`;
  else if (r >= 1) advice = 'Hold. Stop is at break-even, so this trade can no longer lose.';
  else if (r <= -0.7) advice = 'Close to your stop. Do not move it further away. Let the plan work.';
  else advice = 'Hold. Let the stop and target do the work.';
  return { id: String(t._id), direction: t.direction, entry: t.entry, stop: t.stop, target: t.target, lots: t.lots, openedAt: t.openedAt, r: +n2(r), pnl: +n2(move * (t.contract || 100) * t.lots), atBE, advice };
}

async function manageTick() {
  if (st.price === null) return;
  const open = (await store.listTrades()).filter((t) => t.status === 'open');
  st.guard = await store.todayGuard(guardOpts());
  const price = st.price;
  st.trades = open.map((t) => tradeView(t, price));
  for (const t of open) {
    const v = tradeView(t, price);
    const up = t.direction === 'BUY';
    if (up ? price <= t.stop : price >= t.stop) {
      await manageAlert(t, `stop:${t.stop}`, 'exit', v.atBE ? 'Stopped at break-even' : 'EXIT: stop loss hit', `Price ${n2(price)} reached your stop ${n2(t.stop)}. If your broker has not closed it, close it now, then record the exit in the journal.`);
    } else if (up ? price >= t.target : price <= t.target) {
      await manageAlert(t, 'target', 'exit', 'EXIT: target reached, take profit', `Price ${n2(price)} reached your target ${n2(t.target)}. That is about +${n2(v.r)}R. Close the trade (if your broker has not) and record it.`);
    } else if (v.r >= 1 && !v.atBE) {
      await manageAlert(t, 'be', 'action', 'Move your stop to break-even', `The trade is +${n2(v.r)}R. Move the stop to your entry price ${n2(t.entry)} on your broker. Then press "Stop moved" on the Signals page.`, true, { action: 'MOVE_SL', kind: 'be', sl: t.entry });
    }
    const ageH = (Date.now() - new Date(t.openedAt).getTime()) / 3600e3;
    if (ageH > 24 && v.r < 0.5) await manageAlert(t, 'age', 'info', 'Trade is not working', `Open for ${Math.round(ageH)} hours and still below +0.5R. Good trades usually move within a day. Consider closing at market.`);
    const cat = new Date(Date.now() + 7200e3);
    if (cat.getUTCDay() === 5 && cat.getUTCHours() >= 22) await manageAlert(t, `weekend:${cat.toISOString().slice(0, 10)}`, 'action', 'Close before the weekend', 'The market closes at about 24:00 tonight. Gold can open far away on Monday. Close or protect this trade now.', true, { action: 'CLOSE', kind: 'weekend', reason: 'weekend' });
  }
}

// On each H1 close: early exit if structure breaks against the trade, trail the stop, bias flip warning.
async function manageOnClose() {
  if (!ctx) return;
  const open = (await store.listTrades()).filter((t) => t.status === 'open');
  const c = ctx.h1.candles.slice(0, ctx.closedIdx + 1);
  const last = c.at(-1);
  const sw = A.swings(c.slice(-120), 3);
  for (const t of open) {
    const up = t.direction === 'BUY';
    const opened = new Date(t.openedAt).getTime() / 1000;
    const since = sw.filter((p) => p.time >= opened - 6 * H);
    const lows = since.filter((p) => p.type === 'low'), highs = since.filter((p) => p.type === 'high');
    const risk = Math.abs(t.entry - (t.initialStop ?? t.stop));
    const r = ((up ? 1 : -1) * (last.close - t.entry)) / risk;
    const guard = up ? lows.at(-1) : highs.at(-1);
    if (guard && r < 1 && (up ? last.close < guard.price : last.close > guard.price)) {
      await manageAlert(t, `bos:${guard.time}`, 'exit', 'EXIT EARLY: structure broke against you', `The H1 candle closed at ${n2(last.close)}, ${up ? 'below the last swing low' : 'above the last swing high'} ${n2(guard.price)}. The reason for the trade is gone. Closing now (${n2(r)}R) is usually better than waiting for the full −1R.`, true, { action: 'CLOSE', kind: 'exit', reason: 'structure broke' });
    }
    if (r >= 1.5 && guard) {
      const trail = up ? guard.price - 0.3 * ctx.ev.atr : guard.price + 0.3 * ctx.ev.atr;
      if (up ? trail > t.stop : trail < t.stop) await manageAlert(t, `trail:${guard.time}`, 'action', 'Trail your stop', `The trade is +${n2(r)}R. Move the stop to ${n2(trail)}, just ${up ? 'below the latest swing low' : 'above the latest swing high'}, to lock in profit.`, true, { action: 'MOVE_SL', kind: 'trail', sl: +n2(trail) });
    }
    if (ctx.ev.bias && ctx.ev.bias !== (up ? 'up' : 'down')) await manageAlert(t, `flip:${last.time}`, 'info', 'Higher timeframe turned against you', 'The D1 and H4 trends now point the other way. Consider closing, or at least moving the stop to break-even if you are in profit.');
  }
}

function onTick(tick) {
  st.price = tick.price;
  update();
  manageTick()
    .catch((e) => console.warn('[signals] manage', e.message))
    .then(() => { update(); emit('signals:state', publicState()); });
}

function publicState() {
  const { log: l, ...rest } = st;
  return { ...rest, account: acct, sizing: st.signal ? sizing(st.signal.stopDist) : null, log: l.slice(0, 20), telegram: notify.enabled() };
}

function start(ioRef) {
  io = ioRef;
  const run = () => evaluate(false).catch((e) => console.warn('[signals]', e.message));
  NEWS.refresh().catch(() => {});
  run();
  // Re-check every 20 s; force fresh candles just after each hour closes.
  let lastForced = null;
  setInterval(() => {
    NEWS.refresh().catch(() => {});
    const now = Math.floor(Date.now() / 1000);
    if (isWeekend(now)) return;
    const step = tfSecs(); // 1 hour in normal mode, 15 minutes in aggressive mode
    const closed = Math.floor(now / step) * step - step; // open time of the candle that most recently closed
    if (st.lastBarTime !== null && closed <= st.lastBarTime) return;
    // Fetch fresh candles at most twice per candle (30 s and 2-3 min after the close), to respect free API limits.
    const force = lastForced !== closed || (now % step > (step === H ? 180 : 120) && lastForced !== closed + 1);
    if (force) lastForced = lastForced === closed ? closed + 1 : closed;
    if (force || st.lastBarTime === null) evaluate(force).catch((e) => console.warn('[signals]', e.message));
  }, 30000);
}

// "Why no trade today?": replays every closed entry candle since midnight (Zambia time) with the active
// strategy and counts which rule stopped it. Same evaluator as the live engine, same closed-candle data.
const PLAIN = {
  htf: (tf, htf) => `${htf} and ${tf} trends pointed different ways`,
  cycle: (tf) => `the ${tf} wave had already reached the bigger zone (market cycle finished)`,
  structure: (tf) => `${tf} key level / recent high-low not clear yet`,
  range: (tf) => `${tf} was in a range (sideways)`,
  zone: () => 'price did not pull back into an entry zone',
  momentum: () => 'a big candle against the trend had just printed',
  trigger: () => 'no valid entry candle pattern at the zone',
  rr: () => 'the target was too close (reward too small for the risk)',
  gap: () => 'there was a price gap',
  session: () => 'outside London / New York hours (10:00-23:00 Zambia time)',
};
async function todayReport() {
  if (!acct) acct = await ACC.current();
  const L = await loadContext(false);
  const now = Math.floor(Date.now() / 1000);
  const mid = Math.floor((now + 7200) / 86400) * 86400 - 7200; // 00:00 CAT today
  const bars = L.base.candles, step = L.step;
  const tf = L.useM15 ? 'M15' : 'H1', htf = L.useM15 ? 'H1' : (L.strategy.type === 'nci' || L.strategy.type === 'bravefx' ? 'H4' : 'D1/H4');
  const rows = [];
  for (let k = 0; k < bars.length; k++) {
    if (bars[k].time < mid || bars[k].time + step > now) continue;
    let ev = null;
    try { ev = L.fn(k); } catch { ev = null; }
    if (!ev) continue;
    const failed = ev.checks.filter((c) => c.id !== 'size' && !c.pass);
    rows.push({
      time: bars[k].time, at: catTime(bars[k].time + step), close: bars[k].close,
      trend: ev.bias || ev.trends?.h4?.direction || null,
      htfTrend: ev.nci ? ev.nci.htfTrend : ev.bfx ? ev.bfx.htfTrend : ev.trends?.daily?.direction || null,
      failed: failed.map((c) => c.id), labels: failed.map((c) => c.label), direction: ev.plan?.direction,
    });
  }
  // Tally: how many candles each rule blocked, and which rule blocked most often on its own.
  const by = {};
  rows.forEach((r) => r.failed.forEach((id, j) => { (by[id] = by[id] || { id, label: r.labels[j], count: 0 }).count++; }));
  const plain = (id, label) => (PLAIN[id] ? PLAIN[id](tf, htf) : label);
  const blockers = Object.values(by).sort((a, b) => b.count - a.count).map((b) => ({ ...b, plain: plain(b.id, b.label) }));
  const passed = rows.filter((r) => !r.failed.length);
  // Trend timeline: periods where the (bigger TF, entry TF) trends stayed the same.
  const timeline = [];
  rows.forEach((r) => {
    const last = timeline.at(-1);
    if (last && last.htf === r.htfTrend && last.tf === r.trend) { last.to = r.at; last.candles++; }
    else timeline.push({ from: catTime(r.time), to: r.at, htf: r.htfTrend, tf: r.trend, agree: !!r.htfTrend && r.htfTrend === r.trend, candles: 1 });
  });
  const agreeCandles = rows.filter((r) => r.htfTrend && r.htfTrend === r.trend).length;
  const fresh = mixedFeeds(dataFreshness(L.base, step, now), { D1: L.d1, H4: L.h4, H1: L.h1, M15: L.m15 });
  const health = md.feedHealth();
  const guard = await store.todayGuard(guardOpts());
  const sigs = st.log.filter((e) => e.kind === 'signal' && e.at >= mid);
  // One plain-English verdict.
  let verdict;
  if (fresh.demo && !fresh.chosen) verdict = `The real price feed was not working: ${fresh.detail}. No real signals could be made.`;
  else if (fresh.stale) verdict = `The price feed stopped updating (newest ${tf} candle closed ${fresh.ageMin} minutes ago), so the rules could not see today's market. This is a data problem, not the market.`;
  else if (!rows.length) verdict = `No ${tf} candles have closed yet today.`;
  else if (passed.length) verdict = `All the rules passed on ${passed.length} ${tf} candle${passed.length > 1 ? 's' : ''} (${passed.map((r) => `${r.direction} at ${r.at}`).join(', ')}). If no trade was placed then, check the alert history, the daily safety rules and the robot page.`;
  else verdict = `No ${tf} candle passed every rule today. The ${htf} and ${tf} trends agreed on ${agreeCandles} of ${rows.length} candles. Most common blocker: ${blockers[0].plain} (${blockers[0].count} of ${rows.length} candles).`;
  return {
    day: new Date((now + 7200) * 1000).toISOString().slice(0, 10), strategy: { id: L.strategy.id, name: L.strategy.name }, tf, htf,
    candles: rows.length, agreeCandles, passed: passed.map((r) => ({ at: r.at, direction: r.direction })), blockers, timeline,
    rows: rows.map(({ labels, ...r }) => r).slice(-120), verdict, data: fresh, feed: health, guard, tradesToday: guard.tradesToday, signalsToday: sigs.length,
    guardNote: guard.blocked ? `Also: your daily safety rules are blocking new trades right now: ${guard.blocked}${guard.open ? ' If that trade is already closed on MT5, close it in the Journal so signals can start again.' : ''}` : null,
    note: 'High-impact news pauses are checked live only, so they are not in this replay.',
  };
}

// Demo mode only: create a practice signal from the current plan so you can try the whole flow
// (alert → take trade → manager) at any time, even on a weekend.
function simulate() {
  if (!st.demo) throw new Error('Simulated signals are only available with demo data');
  if (!ctx) throw new Error('Engine not ready yet');
  const p = ctx.ev.plan;
  const now = Math.floor(Date.now() / 1000);
  const price = st.price ?? p.entry;
  const up = p.direction === 'BUY';
  const sd = p.stopDist;
  st.signal = {
    id: `sim-${now}`, simulated: true, tf: st.entryTf || 'H1', direction: p.direction, entry: price, stop: +n2(up ? price - sd : price + sd), target: +n2(up ? price + 2 * sd : price - 2 * sd), rr: 2, stopDist: sd, atr: ctx.ev.atr,
    confluences: ctx.ev.confluences.length ? ctx.ev.confluences : ['(practice signal)'], pattern: ctx.ev.pattern.name, barTime: now, validUntil: now + H, maxDrift: +n2(0.4 * ctx.ev.atr), blocked: st.guard?.blocked || null,
  };
  log({ kind: 'signal', title: `${p.direction} signal (practice)`, text: `${p.direction} ~${n2(price)} · SL ${n2(st.signal.stop)} · TP ${n2(st.signal.target)}` });
  emit('signal', st.signal);
  update();
  return st.signal;
}

module.exports = { todayReport, buildZones, setCommandHook: (fn) => { commandHook = fn; }, emitState: () => { update(); emit('signals:state', publicState()); }, get price() { return st.price; }, get status() { return st.status; }, start, onTick, publicState, simulate, refreshTrades: () => manageTick().then(() => { update(); return publicState(); }), _st: st, _manageTick: () => manageTick(), _manageOnClose: () => manageOnClose(), refresh: () => evaluate(false),
  refreshAccount: async () => { acct = await ACC.current(); st.account = acct; st.guard = await store.todayGuard(guardOpts()); update(); emit('signals:state', publicState()); return acct; }, get signal() { return st.signal; } };
