const express = require('express');
const md = require('../services/marketData');
const A = require('../services/analysis');
const S = require('../services/strategy');
const store = require('../services/store');
const E = require('../services/examples');
const B = require('../services/backtest');
const router = express.Router();
const NCI = require('../services/nci');
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => res.status(400).json({ error: e.message }));

// ---------- history examples + backtest (cached for 5 minutes) ----------
const exCache = new Map();
async function history() {
  const [d1, h4, h1] = await Promise.all(['1day', '4h', '1h'].map((i) => md.getCandles(i)));
  const key = `${d1.source}:${h1.candles.at(-1).time}:${Math.floor(Date.now() / 300000)}`;
  if (exCache.has(key)) return exCache.get(key);
  const bt = B.run({ daily: d1.candles, h4: h4.candles, h1: h1.candles });
  const m15 = await md.getCandles('15min');
  // NCI setups for the lessons: M15 base with H1 condition, all history available.
  const LABm = require('../services/lab');
  const nciSt = LABm.byId('nci');
  const nciFn = LABm.evaluator(nciSt, { daily: d1.candles, h4: h4.candles, h1: h1.candles, m15: m15.candles });
  const nciRun = B.run({ daily: d1.candles, h4: h4.candles, h1: h1.candles, bars: m15.candles, startIndex: 200, endIndex: m15.candles.length - 1, signalFn: nciFn, maxBars: 288, manage: { spread: Number(process.env.SPREAD_COST || 0.35) } });
  const fullFn = LABm.evaluator(LABm.byId('nci_full'), { daily: d1.candles, h4: h4.candles, h1: h1.candles, m15: m15.candles });
  const nciFull = B.run({ daily: d1.candles, h4: h4.candles, h1: h1.candles, bars: m15.candles, startIndex: 200, endIndex: m15.candles.length - 1, signalFn: fullFn, maxBars: 288, manage: { spread: Number(process.env.SPREAD_COST || 0.35) } });
  const ctx = { d1, h4, h1, m15, bt, nciFull, nciBt: { bt: nciRun, secs: 900, interval: '15min' } };
  exCache.clear();
  exCache.set(key, ctx);
  return ctx;
}
const TOPICS = {
  candles: ({ h1 }) => E.bigCandles(h1.candles, '1h', 3600).slice(0, 3),
  sessions: ({ h1 }) => E.bigCandles(h1.candles, '1h', 3600).slice(0, 3),
  trend: ({ h4 }, now) => E.pick(E.emaCrosses(h4.candles, '4h', 14400), now),
  structure: ({ h4 }, now) => E.pick(E.structureBreaks(h4.candles, '4h', 14400), now),
  bos: ({ h1 }, now) => E.pick(E.structureBreaks(h1.candles, '1h', 3600), now),
  levels: ({ h1 }, now) => E.pick(E.levelRetests(h1.candles, '1h', 3600, now), now),
  breakout: ({ h1 }, now) => E.pick(E.breakoutRetests(h1.candles, '1h', 3600), now),
  pivots: ({ h1, d1 }, now) => E.pick(E.pivotReactions(h1.candles, d1.candles.slice(-45), 3600), now),
  fib: ({ h4, h1 }, now) => E.pick([...E.fibPullbacks(h4.candles, '4h', 14400), ...E.fibPullbacks(h1.candles, '1h', 3600)], now),
  signals: ({ h1 }, now) => E.pick(E.signalCandles(h1.candles, '1h', 3600), now),
  stops: ({ h1 }, now) => E.stopExamples(h1.candles, '1h', 3600, now).sort((a, b) => b.score - a.score).slice(0, 3),
  backtest: ({ h1, bt }, now) => E.pick(E.backtestExamples(bt, h1.candles, 3600), now, 5),
  ncicandles: ({ m15 }) => E.nciCandles(m15.candles, '15min', 900),
  ncipatterns: ({ m15 }, now) => E.pick(E.nciPatterns(m15.candles, '15min', 900), now, 5),
  ncitrend: ({ h1 }, now) => E.pick(E.nciTrendChanges(h1.candles, '1h', 3600), now, 4),
  nciranges: ({ m15 }, now) => E.pick(E.nciRanges(m15.candles, '15min', 900), now, 4),
  ncicycle: ({ m15, h1 }, now) => E.pick(E.nciCycles(m15.candles, h1.candles), now, 4),
  ncifake: ({ m15 }, now) => { const all = E.nciFakeAndSpecial(m15.candles, '15min', 900); return [...E.pick(all.filter((e) => e.kind === 'fbo'), now, 3), ...E.pick(all.filter((e) => e.kind === 'sc'), now, 3)]; },
  ncirangerules: ({ m15 }, now) => E.pick(E.nciRangeRules(m15.candles, '15min', 900), now, 5),
  ncizones: ({ nciFull }) => { const all = E.nciZoneTrades(nciFull, 900, '15min'); const by = {}; all.forEach((e) => { (by[e.zone] = by[e.zone] || []).push(e); }); return Object.values(by).flatMap((l) => l.slice(-2)).sort((a, b) => b.time - a.time); },
  ncisetups: ({ nciBt }, now) => E.pick(E.backtestExamples(nciBt.bt, null, nciBt.secs).map((e) => ({ ...e, interval: nciBt.interval, story: e.story.map((x) => x.replace('all six market rules passed', 'every NCI rule passed')) })), now, 5),
};
router.get('/nci/cases', wrap(async (req, res) => {
  const [m15, h1] = await Promise.all([md.getCandles('15min'), md.getCandles('1h')]);
  res.json({ source: h1.source, demo: !!h1.demo, cases: require('../services/ncicases').build(m15.candles, h1.candles) });
}));
router.get('/examples/:topic', wrap(async (req, res) => {
  const fn = TOPICS[req.params.topic];
  if (!fn) return res.status(404).json({ error: 'Unknown topic' });
  const ctx = await history();
  const now = Math.floor(Date.now() / 1000);
  const examples = fn(ctx, now).map((e) => ({ ...e, ago: E.ago(e.time, now), i: undefined }));
  const extra = {};
  if (req.params.topic === 'sessions') extra.hours = E.sessionStats(ctx.h1.candles);
  res.json({ topic: req.params.topic, source: ctx.h1.source, demo: !!ctx.h1.demo, examples, ...extra });
}));
// Replay practice: a random past moment (or a real past setup). Future candles are sent separately
// and only drawn after you decide.
router.get('/practice/round', wrap(async (req, res) => {
  const ctx = await history();
  const h1 = ctx.h1.candles;
  const hourCat = (t) => (new Date(t * 1000).getUTCHours() + 2) % 24;
  let i;
  const setups = ctx.bt.trades.filter((t) => t.index < h1.length - 30);
  if (req.query.mode === 'setups' && setups.length) i = setups[Math.floor(Math.random() * setups.length)].index;
  else {
    for (let tries = 0; tries < 200; tries++) {
      i = 320 + Math.floor(Math.random() * (h1.length - 360));
      if (hourCat(h1[i].time) >= 10 && hourCat(h1[i].time) <= 22) break;
    }
  }
  const ev = B.evalAt({ daily: ctx.d1.candles, h4: ctx.h4.candles, h1 }, i);
  if (!ev) return res.status(500).json({ error: 'Not enough history for practice yet' });
  const market = ev.checks.filter((c) => c.id !== 'size');
  const coachSaid = market.every((c) => c.pass) ? 'TRADE' : 'SKIP';
  const plans = {};
  ['BUY', 'SELL'].forEach((dir) => {
    const up = dir === 'BUY';
    const sd = Math.max(1.5 * ev.atr, 1);
    const plan = { direction: dir, entry: h1[i].close, stop: A.round(up ? h1[i].close - sd : h1[i].close + sd), target: A.round(up ? h1[i].close + 2 * sd : h1[i].close - 2 * sd), rr: 2, stopDist: A.round(sd) };
    plans[dir] = { ...plan, ...B.simulate(h1, i, plan, 48) };
  });
  res.json({
    source: ctx.h1.source, demo: !!ctx.h1.demo,
    barTime: h1[i].time, past: h1.slice(i - 160, i + 1), future: h1.slice(i + 1, i + 49),
    levels: A.supportResistance(h1.slice(i - 200, i + 1), { maxLevels: 6 }).levels,
    ema50: A.ema(h1.slice(i - 260, i + 1), 50).slice(-160),
    coach: { said: coachSaid, verdict: ev.verdict, checks: market, bias: ev.bias, plan: ev.plan, atr: ev.atr },
    plans,
  });
}));
router.post('/practice/result', wrap(async (req, res) => res.json(await store.addPractice(req.body))));
router.get('/practice/stats', wrap(async (req, res) => res.json(await store.practiceStats())));

// ---------- live signals + trade manager ----------
const signals = require('../services/signals');
const ACC = require('../services/account');
// Account balance, Exness Cent or Standard, and normal / aggressive mode.
router.get('/account', wrap(async (req, res) => res.json({ ...(await ACC.current()), streaks: ACC.streakTable() })));
router.post('/account', wrap(async (req, res) => {
  const a = await ACC.save(req.body || {});
  await signals.refresh().catch(() => {});
  await signals.refreshAccount();
  res.json({ ...a, streaks: ACC.streakTable() });
}));
// After a signal trade closes, add its profit/loss to the balance (so the peak and the brake stay correct).
async function closeHook(before, after) {
  if (before && before.status === 'open' && after && after.status !== 'open' && after.source === 'signal') {
    await ACC.applyPnl(after.pnl);
    await signals.refreshAccount();
  }
}
// "Why no trade today?" report for the Live signals page.
router.get('/signals/today', wrap(async (req, res) => {
  const r = await signals.todayReport();
  const at = await require('../services/autotrade').status();
  const mid = Math.floor((Date.now() / 1000 + 7200) / 86400) * 86400 - 7200;
  r.robot = {
    enabled: at.config.enabled, online: at.online, lastContact: at.robot ? at.robot.at : null, tradeMode: at.robot ? at.robot.tradeMode : null,
    allowLive: at.config.allowLive, algo: at.robot ? at.robot.algo : null, events: at.events.filter((e) => e.at >= mid).slice(0, 10),
  };
  res.json(r);
}));
router.get('/signals/state', wrap(async (req, res) => res.json(await signals.refreshTrades())));
// "I took this signal": records it in the journal so the trade manager starts watching it.
router.post('/signals/take', wrap(async (req, res) => {
  const s = signals.signal;
  if (!s || s.id !== req.body.signalId) return res.status(400).json({ error: 'That signal is no longer active' });
  const acct = await ACC.current();
  const t = await store.addTrade({
    direction: s.direction, entry: req.body.entry || s.entry, stop: s.stop, target: s.target, lots: req.body.lots || 0.01,
    timeframe: s.tf === 'M15' ? '15min' : '1h', contract: acct.contract,
    isPaper: req.body.isPaper !== false, source: 'signal', signalId: s.id,
    rulesFollowed: ['session', 'htf', 'structure', 'zone', 'trigger', 'rr', 'size'], notes: `Live signal: ${s.confluences.join(', ')}; ${s.pattern}`,
  });
  res.status(201).json(t);
}));
router.post('/signals/simulate', wrap(async (req, res) => res.json(signals.simulate())));
router.post('/trades/:id/breakeven', wrap(async (req, res) => {
  const cur = (await store.listTrades()).find((t) => String(t._id) === req.params.id);
  if (!cur) return res.status(404).json({ error: 'Trade not found' });
  res.json(await store.updateTrade(req.params.id, { stop: cur.entry, initialStop: cur.initialStop ?? cur.stop }));
}));
router.post('/trades/:id/close', wrap(async (req, res) => {
  const exit = Number(req.body.exit);
  if (!exit) return res.status(400).json({ error: 'Exit price required' });
  const before = (await store.listTrades()).find((t) => String(t._id) === req.params.id);
  const after = await store.updateTrade(req.params.id, { exit });
  await closeHook(before, after);
  res.json(after);
}));


// ---------- MT5 robot (Expert Advisor) bridge ----------
const AT = require('../services/autotrade');
const ea = (fn) => async (req, res) => {
  res.type('text/plain');
  try {
    if (!(await AT.checkToken(req.get('authorization')))) {
      await new Promise((r) => setTimeout(r, 400)); // slows down token guessing
      return res.status(401).send('ok=0\nerror=bad token\n');
    }
    res.send(await fn(req.body || {}));
  } catch (e) { res.status(400).send(`ok=0\nerror=${String(e.message).replace(/\n/g, ' ')}\n`); }
};
router.post('/ea/poll', ea((b) => AT.poll(b)));
router.post('/ea/opened', ea((b) => AT.opened(b)));
router.post('/ea/closed', ea((b) => AT.closed(b)));
router.post('/ea/event', ea((b) => AT.robotEvent(b)));
router.post('/ea/marks', ea((b) => require('../services/eamarks').build(b)));
// Auto-trade page (protected by ADMIN_PASSWORD when set).
router.get('/autotrade', wrap(async (req, res) => res.json(await AT.status())));
router.post('/autotrade', wrap(async (req, res) => res.json(await AT.saveCfg(req.body || {}))));
router.post('/autotrade/token', wrap(async (req, res) => res.json(await AT.newToken())));
router.delete('/autotrade/token', wrap(async (req, res) => res.json(await AT.revokeToken())));
router.post('/autotrade/close-all', wrap(async (req, res) => { AT.closeAll(); res.json({ ok: true }); }));


// ---------- Daily market briefing ----------
const BR = require('../services/briefing');
router.get('/briefings', wrap(async (req, res) => {
  const list = await store.listBriefings(Math.min(200, Number(req.query.limit) || 60));
  res.json({ config: await BR.cfg(), stats: BR.stats(list), briefings: list });
}));
router.get('/briefings/latest', wrap(async (req, res) => res.json((await store.listBriefings(1))[0] || null)));
router.post('/briefings/now', wrap(async (req, res) => res.json(await BR.build({ kind: req.body.kind === 'newyork' ? 'newyork' : 'london', deliver: req.body.deliver !== false }))));
router.post('/briefings/config', wrap(async (req, res) => res.json(await BR.saveCfg(req.body || {}))));
router.post('/briefings/backfill', wrap(async (req, res) => res.json({ made: await BR.backfill(Math.min(20, Number(req.body.days) || 10)) })));

// ---------- Strategy Lab ----------
const LAB = require('../services/lab');
let labCache = null;
async function labResult(force = false) {
  const ctx = await history();
  const m15 = await md.getCandles('15min');
  const active = await store.getSetting('strategy', 'gtp');
  const key = `${ctx.h1.source}:${ctx.h1.candles.at(-1).time}:${m15.candles.at(-1).time}:${active}`;
  if (!force && labCache && labCache.key === key) return labCache.data;
  const lctx = { daily: ctx.d1.candles, h4: ctx.h4.candles, h1: ctx.h1.candles, m15: m15.candles };
  // CNII re-tunes itself once a day (or when the data source changes), before the Lab tests it.
  const CNII = require('../services/cnii');
  const tkey = `${m15.source}:${new Date(m15.candles.at(-1).time * 1000).toISOString().slice(0, 10)}`;
  const before = JSON.stringify(CNII.params());
  CNII.tune(lctx, { key: tkey, force: force === 'cnii' });
  if (JSON.stringify(CNII.params()) !== before || force === 'cnii') { await CNII.save(store); if (active === 'cnii') signals.refresh().catch(() => {}); }
  labCache = { key, data: { ...LAB.run(lctx, { active }), cnii: CNII.info() } };
  return labCache.data;
}
router.get('/lab', wrap(async (req, res) => {
  const ctx = await history();
  const data = await labResult();
  res.json({ ...data, source: ctx.h1.source, demo: !!ctx.h1.demo, active: await store.getSetting('strategy', 'gtp'), auto: await labAuto() });
}));
// Evidence-based default: once a day the Lab re-tests every strategy on REAL data and, if one made money on
// both the training and the unseen months (with at least 8 unseen trades), live signals switch to it.
// Choosing a strategy yourself turns this off. Never runs on demo data.
const labAuto = async () => ({ on: true, ...((await store.getSetting('labAuto', {})) || {}) });
async function autoPick() {
  const cfg = await labAuto();
  const ctx = await history();
  const stamp = Math.floor(Date.now() / 1000);
  if (ctx.h1.demo) return store.setSetting('labAuto', { ...cfg, lastRun: stamp, note: 'Demo data: automatic choice is off until real prices load.' });
  const data = await labResult(true);
  const active = await store.getSetting('strategy', 'gtp');
  const rec = data.results.find((r) => r.id === data.recommended);
  const cur = data.results.find((r) => r.id === active);
  let note;
  if (!cfg.on) note = `Automatic choice is off (you picked the strategy yourself). Best on unseen months: ${rec ? rec.name : 'none passed'}.`;
  else if (rec && rec.test.closed >= 8) {
    if (rec.id !== active) { await store.setSetting('strategy', rec.id); await signals.refresh(); }
    note = `Using ${rec.name}: ${rec.test.totalR > 0 ? '+' : ''}${rec.test.totalR}R on ${rec.test.closed} unseen trades.`;
  } else note = `No strategy passed the unseen-months test with 8+ trades, so ${cur ? cur.name : active} was kept. ${cur && cur.test.totalR < 0 ? 'It LOST money on the unseen months: consider pausing real-money trading.' : ''}`;
  const out = { ...cfg, lastRun: stamp, note, warning: !!(cur && cur.test.totalR < 0 && !(rec && cfg.on)) };
  await store.setSetting('labAuto', out);
  return out;
}
router.autoPick = autoPick;
router.labResult = labResult;
router.post('/lab/auto', wrap(async (req, res) => {
  const cfg = await labAuto();
  await store.setSetting('labAuto', { ...cfg, on: req.body.on === true || req.body.on === 'true' });
  res.json(await autoPick());
}));
router.post('/lab/cnii/tune', wrap(async (req, res) => {
  const data = await labResult('cnii');
  res.json({ ok: true, cnii: data.cnii });
}));
router.post('/lab/use', wrap(async (req, res) => {
  const st = LAB.STRATEGIES.find((x) => x.id === req.body.id);
  if (!st) return res.status(400).json({ error: 'Unknown strategy' });
  await store.setSetting('strategy', st.id);
  await store.setSetting('labAuto', { ...(await labAuto()), on: false }); // your choice wins over the automatic one
  await signals.refresh();
  res.json({ ok: true, active: st.id, name: st.name });
}));

router.get('/backtest', wrap(async (req, res) => {
  const { bt, h1 } = await history();
  const now = Math.floor(Date.now() / 1000);
  res.json({ source: h1.source, demo: !!h1.demo, ...bt, examples: E.backtestExamples(bt, h1.candles, 3600).map((e) => ({ ...e, ago: E.ago(e.time, now) })).reverse() });
}));


router.get('/candles/:interval', wrap(async (req, res) => {
  res.json(await md.getCandles(req.params.interval));
}));

// Full coach analysis. The strategy always reads D1 + H4 + H1; the overlays follow the chart's interval.
router.get('/analysis', wrap(async (req, res) => {
  const interval = md.INTERVALS[req.query.interval] ? req.query.interval : '1h';
  const balance = Math.max(1, Number(req.query.balance) || 100);
  const riskPct = Math.min(10, Math.max(0.1, Number(req.query.risk) || 1));
  const [d1, h4, h1] = await Promise.all(['1day', '4h', '1h'].map((i) => md.getCandles(i)));
  const chartData = interval === '1h' ? h1 : interval === '4h' ? h4 : interval === '1day' ? d1 : await md.getCandles(interval);
  const candles = chartData.candles;
  const coach = S.evaluate({ daily: d1.candles, h4: h4.candles, entry: h1.candles, balance, riskPct });
  const st = A.marketStructure(candles, 3);
  // When your coach's NCI strategy is active, the dashboard check shows the NCI rules instead.
  let strategyCheck = null;
  const activeSt = LAB.byId(await store.getSetting('strategy', 'gtp'));
  if (activeSt.type === 'nci' || activeSt.type === 'bravefx') {
    const EV = activeSt.type === 'nci' ? NCI : require('../services/bravefx');
    const m15 = activeSt.rules.base === '15min' ? (interval === '15min' ? chartData : await md.getCandles('15min')) : null;
    const bars = m15 ? m15.candles : h1.candles, secs = m15 ? 900 : 3600;
    const i = NCI.lastClosed(bars, Math.floor(Date.now() / 1000), secs);
    if (i > 60) {
      const ev = EV.evaluate({ daily: d1.candles, h4: h4.candles, h1: h1.candles, m15: m15 && m15.candles }, i, activeSt.rules);
      if (ev) strategyCheck = { title: activeSt.type === 'nci' ? `Strategy check · NCI (${ev.entryTf} entry, your coach)` : `Strategy check · BraveFx (${ev.entryTf} entry)`, verdict: ev.verdict, checks: ev.checks, passed: ev.passed, total: ev.total };
    }
  }
  res.json({
    strategyCheck,
    interval,
    source: chartData.source, demo: !!chartData.demo, warning: chartData.warning || null,
    candles,
    overlays: {
      ema50: A.ema(candles, 50),
      ema200: A.ema(candles, 200),
      structure: st.points.slice(-24).map((p) => ({ time: p.time, price: p.price, type: p.type, label: p.label })),
      structureBias: st.bias,
      bos: st.bos,
      sr: A.supportResistance(candles, { depth: 3, maxLevels: 6 }).levels,
      fib: A.fibonacci(st),
      atr: A.atr(candles, 14),
      nci: NCI.overlay(candles, 400),
      bfx: candles.length > 200 ? require('../services/bravefx').overlay(candles, { count: 160 }) : null,
    },
    coach,
  });
}));

router.get('/journal', wrap(async (req, res) => res.json(await store.listTrades())));
router.get('/journal/stats', wrap(async (req, res) => res.json(await store.stats())));
router.post('/journal', wrap(async (req, res) => {
  const body = { ...req.body };
  if (body.contract === undefined) body.contract = (await ACC.current()).contract;
  res.status(201).json(await store.addTrade(body));
}));
router.put('/journal/:id', wrap(async (req, res) => {
  const before = (await store.listTrades()).find((x) => String(x._id) === req.params.id);
  const t = await store.updateTrade(req.params.id, req.body);
  if (!t) return res.status(404).json({ error: 'Trade not found' });
  await closeHook(before, t);
  res.json(t);
}));
router.delete('/journal/:id', wrap(async (req, res) => { await store.deleteTrade(req.params.id); res.json({ ok: true }); }));

router.get('/progress', wrap(async (req, res) => res.json(await store.getProgress())));
router.post('/progress/:lessonId', wrap(async (req, res) => res.json(await store.completeLesson(req.params.lessonId, req.body.quizCorrect))));
router.delete('/progress', wrap(async (req, res) => { await store.resetProgress(); res.json({ ok: true }); }));

router.get('/drawings', wrap(async (req, res) => res.json(await store.listDrawings())));
router.post('/drawings', wrap(async (req, res) => res.status(201).json(await store.addDrawing(req.body))));
router.put('/drawings/:id', wrap(async (req, res) => {
  const d = await store.updateDrawing(req.params.id, req.body);
  if (!d) return res.status(404).json({ error: 'Drawing not found' });
  res.json(d);
}));
router.delete('/drawings/:id', wrap(async (req, res) => { await store.deleteDrawing(req.params.id); res.json({ ok: true }); }));

router.post('/position-size', express.json(), (req, res) => {
  const { balance, riskPct, entry, stop } = req.body;
  const stopDistance = Math.abs(Number(entry) - Number(stop));
  if (!stopDistance) return res.status(400).json({ error: 'Entry and stop must differ' });
  res.json({ stopDistance, ...S.positionSize({ balance: Number(balance), riskPct: Number(riskPct), stopDistance }) });
});


router.post('/telegram/test', wrap(async (req, res) => {
  const notify = require('../services/notify');
  if (!notify.enabled()) return res.status(400).json({ error: 'Telegram is not set up: add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to .env and restart.' });
  const ok = await notify.telegram('✅ Gold Coach test: Telegram alerts are working.');
  if (ok === false) return res.status(502).json({ error: 'Telegram refused the message: check the token and chat id, and send your bot one message first.' });
  res.json({ ok: true });
}));

// ---------- Overview (home dashboard) ----------
router.get('/overview', wrap(async (req, res) => {
  const lessonsAll = require('../data/lessons');
  const notify = require('../services/notify');
  const [sig, brief, acct, at, prog, jstats, trades, strategyId, labA] = await Promise.all([
    Promise.resolve(signals.publicState()), store.listBriefings(1).then((l) => l[0] || null), ACC.current(), AT.status(),
    store.getProgress(), store.stats(), store.listTrades(), store.getSetting('strategy', null), store.getSetting('labAuto', null),
  ]);
  const st = LAB.byId(strategyId || 'gtp');
  const done = new Set(prog.map((p) => p.lessonId));
  const nciIds = lessonsAll.filter((l) => l.id >= 23).map((l) => l.id);
  const demoData = md.providerName() === 'demo' || !!sig.demo;
  const setup = [
    { id: 'data', label: 'Real gold prices connected', hint: 'Add a free TWELVE_DATA_API_KEY in .env (or let it use Yahoo).', done: !demoData, href: '/guides#3-configure-the-app-env' },
    { id: 'strategy', label: 'Strategy chosen in the Strategy Lab', hint: 'Pick “NCI market structure” (your coach) or let the Lab auto-pick.', done: !!strategyId, href: '/lab' },
    { id: 'account', label: 'Account size and type set', hint: 'Balance, Cent or Standard, normal or aggressive mode.', done: !!(await store.getSetting('account', null)), href: '/signals' },
    { id: 'telegram', label: 'Telegram alerts connected', hint: 'Signals and morning briefings on your phone.', done: notify.enabled(), href: '/guides#7-telegram-alerts-and-daily-briefings' },
    { id: 'lessons', label: 'NCI lessons finished (23–36)', hint: `${nciIds.filter((i) => done.has(i)).length} of ${nciIds.length} done.`, done: nciIds.every((i) => done.has(i)), href: '/lessons' },
    { id: 'cases', label: 'Pass the NCI 20 cases (16/20)', hint: 'Graded practice on past gold charts.', done: null, href: '/nci-cases' },
    { id: 'robot', label: 'MT5 robot connected on a DEMO account', hint: 'Compile the EA, allow WebRequest, paste the token.', done: !!(at.robot), href: '/guides#8-install-the-mt5-robot-exness' },
    { id: 'demo30', label: '30 demo trades in the journal', hint: `${jstats.closed} closed so far.`, done: jstats.closed >= 30, href: '/journal' },
  ];
  res.json({
    user: req.user, now: Math.floor(Date.now() / 1000),
    price: sig.price, demo: demoData, provider: md.providerName(),
    signal: { status: sig.status, headline: sig.headline, detail: sig.detail, bias: sig.bias, entryTf: sig.entryTf, signal: sig.signal || null, session: (sig.checks || []).find((c) => c.id === 'session') || null },
    briefing: brief ? { headline: brief.data?.headline, bias: brief.bias, at: brief.at, kind: brief.kind, nci: brief.data?.nci?.text || null, grade: brief.grade || null } : null,
    strategy: { id: st.id, name: st.name, auto: labA ? labA.on !== false : true, chosen: !!strategyId },
    account: { balance: acct.balance, type: acct.type, mode: acct.mode, riskPct: acct.riskPct, riskAmount: acct.riskAmount, brake: acct.brake },
    robot: { enabled: !!at.config.enabled, online: at.online, last: at.robot ? { at: at.robot.at, account: at.robot.accountType || at.robot.mode || null, balance: at.robot.balance ?? null } : null },
    learning: { done: done.size, total: lessonsAll.length, nciDone: nciIds.filter((i) => done.has(i)).length, nciTotal: nciIds.length, next: lessonsAll.find((l) => !done.has(l.id)) ? { id: lessonsAll.find((l) => !done.has(l.id)).id, title: lessonsAll.find((l) => !done.has(l.id)).title } : null },
    journal: { ...jstats, curve: undefined, recent: trades.slice(0, 5).map((t) => ({ direction: t.direction, entry: t.entry, status: t.status, r: t.rMultiple, at: t.openedAt, paper: t.isPaper })) },
    setup,
  });
}));

module.exports = router;
