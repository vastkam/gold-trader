// Journal + progress storage. Uses MongoDB when MONGODB_URI connects;
// otherwise keeps working with a local JSON file so the coach never blocks you.
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Trade = require('../models/Trade');
const Progress = require('../models/Progress');
const Drawing = require('../models/Drawing');
const PracticeResult = require('../models/PracticeResult');
const Setting = require('../models/Setting');
const User = require('../models/User');

const FILE = path.join(__dirname, '..', 'data', 'local-store.json');
let useMongo = false;
let mem = { trades: [], progress: [], drawings: [], practice: [], settings: {}, briefings: [], users: [] };

async function connect(uri) {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 });
    useMongo = true;
    console.log(`[db] Connected to MongoDB`);
  } catch (err) {
    useMongo = false;
    console.warn(`[db] MongoDB not reachable (${err.message}). Saving to ${FILE} instead.`);
    try { mem = { ...mem, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch { /* first run */ }
  }
}
const save = () => fs.writeFileSync(FILE, JSON.stringify(mem, null, 2));
const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// Result maths. Risk ($) = |entry - stop| x 100 x lots. R multiple = P/L / risk.
function settle(t) {
  const cs = t.contract || 100; // 100 oz per lot on a standard account, 1 oz per lot on an Exness Cent account
  const risk = Math.abs(t.entry - (t.initialStop ?? t.stop)) * cs * t.lots;
  if (t.exit === null || t.exit === undefined || t.exit === '') {
    t.status = 'open'; t.pnl = 0; t.rMultiple = 0; t.exit = null;
    return t;
  }
  const move = t.direction === 'BUY' ? t.exit - t.entry : t.entry - t.exit;
  t.pnl = Math.round(move * cs * t.lots * 100) / 100;
  t.rMultiple = risk ? Math.round((t.pnl / risk) * 100) / 100 : 0;
  t.status = Math.abs(t.rMultiple) < 0.1 ? 'breakeven' : t.pnl > 0 ? 'win' : 'loss';
  return t;
}
function clean(body) {
  const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
  return {
    direction: body.direction === 'SELL' ? 'SELL' : 'BUY',
    timeframe: body.timeframe || '1h',
    entry: num(body.entry), stop: num(body.stop), target: num(body.target), exit: num(body.exit),
    lots: num(body.lots) || 0.01,
    contract: Number(body.contract) === 1 ? 1 : 100,
    rulesFollowed: Array.isArray(body.rulesFollowed) ? body.rulesFollowed : body.rulesFollowed ? [body.rulesFollowed] : [],
    emotion: String(body.emotion || 'calm').slice(0, 40),
    notes: String(body.notes || '').slice(0, 2000),
    isPaper: body.isPaper !== false && body.isPaper !== 'false',
    initialStop: num(body.initialStop) ?? num(body.stop),
    source: body.source === 'signal' ? 'signal' : 'manual',
    signalId: String(body.signalId || '').slice(0, 60),
    eaTicket: String(body.eaTicket || '').slice(0, 30),
    openedAt: body.openedAt ? new Date(body.openedAt) : new Date(),
  };
}

async function listTrades() {
  if (useMongo) return Trade.find().sort({ openedAt: -1 }).lean();
  return [...mem.trades].sort((a, b) => new Date(b.openedAt) - new Date(a.openedAt));
}
async function addTrade(body) {
  const t = settle(clean(body));
  if ([t.entry, t.stop, t.target].some((x) => x === null || Number.isNaN(x))) throw new Error('Entry, stop and target are required numbers');
  if (useMongo) return (await Trade.create(t)).toObject();
  const doc = { _id: id(), ...t, createdAt: new Date() };
  mem.trades.push(doc); save();
  return doc;
}
async function updateTrade(tid, body) {
  if (useMongo) {
    const cur = await Trade.findById(tid).lean();
    if (!cur) return null;
    const t = settle({ ...cur, ...clean({ ...cur, ...body }) });
    return Trade.findByIdAndUpdate(tid, t, { new: true }).lean();
  }
  const i = mem.trades.findIndex((x) => x._id === tid);
  if (i < 0) return null;
  mem.trades[i] = { ...mem.trades[i], ...settle(clean({ ...mem.trades[i], ...body })) };
  save();
  return mem.trades[i];
}
async function deleteTrade(tid) {
  if (useMongo) return Trade.findByIdAndDelete(tid);
  mem.trades = mem.trades.filter((x) => x._id !== tid); save();
  return true;
}

// Stats: win rate = wins / closed, expectancy = average R per closed trade,
// profit factor = gross profit / gross loss.
async function stats() {
  const trades = await listTrades();
  const closed = trades.filter((t) => t.status !== 'open');
  const wins = closed.filter((t) => t.status === 'win');
  const losses = closed.filter((t) => t.status === 'loss');
  const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const rules = closed.length ? closed.reduce((s, t) => s + (t.rulesFollowed?.length || 0), 0) / closed.length : 0;
  let equity = 0;
  const curve = [...closed].reverse().map((t) => ({ time: Math.floor(new Date(t.openedAt).getTime() / 1000), value: Math.round((equity += t.rMultiple) * 100) / 100 }));
  return {
    total: trades.length, closed: closed.length, open: trades.length - closed.length,
    wins: wins.length, losses: losses.length,
    winRate: closed.length ? Math.round((wins.length / closed.length) * 1000) / 10 : 0,
    expectancy: closed.length ? Math.round((closed.reduce((s, t) => s + t.rMultiple, 0) / closed.length) * 100) / 100 : 0,
    profitFactor: grossLoss ? Math.round((grossWin / grossLoss) * 100) / 100 : grossWin ? '∞' : 0,
    netPnl: Math.round((grossWin - grossLoss) * 100) / 100,
    avgRulesFollowed: Math.round(rules * 10) / 10,
    curve,
  };
}

async function getProgress() {
  if (useMongo) return Progress.find().lean();
  return mem.progress;
}
async function completeLesson(lessonId, quizCorrect) {
  const doc = { lessonId: Number(lessonId), quizCorrect: !!quizCorrect, completedAt: new Date() };
  if (useMongo) return Progress.findOneAndUpdate({ lessonId: doc.lessonId }, doc, { upsert: true, new: true }).lean();
  mem.progress = mem.progress.filter((p) => p.lessonId !== doc.lessonId).concat(doc); save();
  return doc;
}
async function resetProgress() {
  if (useMongo) return Progress.deleteMany({});
  mem.progress = []; save();
}

// ---------- Chart drawings ----------
const TYPES = ['trend', 'hline', 'rect', 'fib', 'text'];
function cleanDrawing(b) {
  if (!TYPES.includes(b.type)) throw new Error('Unknown drawing type');
  const points = (Array.isArray(b.points) ? b.points : []).slice(0, 2).map((p) => ({ time: Number(p.time), price: Number(p.price) }));
  if (!points.length || points.some((p) => !Number.isFinite(p.time) || !Number.isFinite(p.price))) throw new Error('Drawing needs valid points');
  return {
    type: b.type, points,
    color: /^#[0-9a-fA-F]{6}$/.test(b.color || '') ? b.color : '#e2b54a',
    text: String(b.text || '').slice(0, 200),
    interval: String(b.interval || '1h').slice(0, 10),
  };
}
async function listDrawings() {
  if (useMongo) return Drawing.find().sort({ createdAt: 1 }).lean();
  return mem.drawings;
}
async function addDrawing(body) {
  const d = cleanDrawing(body);
  if (useMongo) return (await Drawing.create(d)).toObject();
  const doc = { _id: id(), ...d, createdAt: new Date() };
  mem.drawings.push(doc); save();
  return doc;
}
async function updateDrawing(did, body) {
  if (useMongo) {
    const cur = await Drawing.findById(did).lean();
    if (!cur) return null;
    return Drawing.findByIdAndUpdate(did, cleanDrawing({ ...cur, ...body }), { new: true }).lean();
  }
  const i = mem.drawings.findIndex((x) => x._id === did);
  if (i < 0) return null;
  mem.drawings[i] = { ...mem.drawings[i], ...cleanDrawing({ ...mem.drawings[i], ...body }) }; save();
  return mem.drawings[i];
}
async function deleteDrawing(did) {
  if (did === 'all') {
    if (useMongo) return Drawing.deleteMany({});
    mem.drawings = []; save(); return true;
  }
  if (useMongo) return Drawing.findByIdAndDelete(did);
  mem.drawings = mem.drawings.filter((x) => x._id !== did); save();
  return true;
}

// ---------- Replay practice ----------
async function addPractice(b) {
  const doc = { barTime: Number(b.barTime), choice: ['BUY', 'SELL', 'SKIP'].includes(b.choice) ? b.choice : 'SKIP', coachSaid: String(b.coachSaid || '').slice(0, 20), r: Number(b.r) || 0, result: String(b.result || '').slice(0, 20) };
  if (useMongo) return (await PracticeResult.create(doc)).toObject();
  mem.practice = mem.practice || [];
  mem.practice.push({ _id: id(), ...doc, createdAt: new Date() }); save();
  return doc;
}
async function practiceStats() {
  const xs = useMongo ? await PracticeResult.find().lean() : (mem.practice || []);
  const taken = xs.filter((x) => x.choice !== 'SKIP');
  const agree = xs.filter((x) => (x.coachSaid === 'TRADE' ? x.choice !== 'SKIP' : x.choice === 'SKIP')).length;
  return {
    rounds: xs.length, taken: taken.length,
    totalR: Math.round(taken.reduce((s, x) => s + x.r, 0) * 100) / 100,
    wins: taken.filter((x) => x.r > 0).length,
    agreeWithCoach: xs.length ? Math.round((agree / xs.length) * 100) : 0,
  };
}

// Daily safety rules for live signals (Zambia calendar day).
// maxTrades: 2 in normal mode, 3 in aggressive mode. maxLosses: 2 in both (stop for the day).
async function todayGuard({ maxTrades = 2, maxLosses = 2 } = {}) {
  const trades = await listTrades();
  const dayKey = (d) => new Date(new Date(d).getTime() + 7200e3).toISOString().slice(0, 10);
  const today = dayKey(Date.now());
  const t = trades.filter((x) => dayKey(x.openedAt) === today);
  const losses = t.filter((x) => x.status === 'loss').length;
  const open = trades.filter((x) => x.status === 'open');
  const words = ['zero', 'one', 'two', 'three', 'four', 'five'];
  const W = (n) => words[n] || String(n);
  let blocked = null;
  if (open.length) blocked = 'You already have an open trade. One trade at a time.';
  else if (losses >= maxLosses) blocked = `${W(maxLosses).replace(/^./, (c) => c.toUpperCase())} losses today. Daily rule: stop trading until tomorrow.`;
  else if (t.length >= maxTrades) blocked = `${W(maxTrades).replace(/^./, (c) => c.toUpperCase())} trades today already. Daily rule: maximum ${W(maxTrades)}.`;
  return { tradesToday: t.length, lossesToday: losses, open: open.length, maxTrades, maxLosses, blocked };
}

// ---------- Market briefings ----------
const Briefing = require('../models/Briefing');
async function addBriefing(b) {
  if (useMongo) return (await Briefing.create(b)).toObject();
  const doc = { _id: id(), ...b, grade: b.grade ?? null, createdAt: new Date() };
  mem.briefings = [...(mem.briefings || []), doc].slice(-400); save();
  return doc;
}
async function listBriefings(limit = 60) {
  if (useMongo) return Briefing.find().sort({ at: -1 }).limit(limit).lean();
  return [...(mem.briefings || [])].sort((a, b) => b.at - a.at).slice(0, limit);
}
async function updateBriefing(bid, patch) {
  if (useMongo) return Briefing.findByIdAndUpdate(bid, patch, { new: true }).lean();
  const b = (mem.briefings || []).find((x) => String(x._id) === String(bid));
  if (!b) return null;
  Object.assign(b, patch); save();
  return b;
}

async function getSetting(key, fallback = null) {
  if (useMongo) { const d = await Setting.findOne({ key }).lean(); return d ? d.value : fallback; }
  return (mem.settings || {})[key] ?? fallback;
}
async function setSetting(key, value) {
  if (useMongo) return Setting.findOneAndUpdate({ key }, { key, value }, { upsert: true, new: true }).lean();
  mem.settings = { ...(mem.settings || {}), [key]: value }; save();
  return value;
}


// ---------- website users (login) ----------
async function countUsers() {
  if (useMongo) return User.countDocuments();
  return (mem.users || []).length;
}
async function findUser(username) {
  const u = String(username || '').toLowerCase().trim();
  if (useMongo) return User.findOne({ username: u }).lean();
  return (mem.users || []).find((x) => x.username === u) || null;
}
async function createUser({ username, name, passwordHash, role = 'admin' }) {
  const doc = { username: String(username).toLowerCase().trim(), name: name || username, passwordHash, role, sessionVersion: 1, createdAt: new Date() };
  if (useMongo) return (await User.create(doc)).toObject();
  mem.users = mem.users || [];
  const u = { _id: id(), ...doc };
  mem.users.push(u); save();
  return u;
}
async function updateUser(username, patch) {
  const u = String(username).toLowerCase();
  if (useMongo) return User.findOneAndUpdate({ username: u }, patch, { new: true }).lean();
  const x = (mem.users || []).find((y) => y.username === u);
  if (!x) return null;
  if (patch.$inc) { Object.entries(patch.$inc).forEach(([k, v]) => { x[k] = (x[k] || 0) + v; }); delete patch.$inc; }
  Object.assign(x, patch); save();
  return x;
}

module.exports = { countUsers, findUser, createUser, updateUser, addBriefing, listBriefings, updateBriefing, getSetting, setSetting, todayGuard, addPractice, practiceStats, listDrawings, addDrawing, updateDrawing, deleteDrawing, connect, listTrades, addTrade, updateTrade, deleteTrade, stats, getProgress, completeLesson, resetProgress, usingMongo: () => useMongo };
