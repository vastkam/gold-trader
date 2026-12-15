// Your account settings and the risk mode.
// Normal mode: 1% risk, H1 entries, max 2 trades a day.
// Aggressive mode: 3-5% risk (your choice), M15 entries inside H1 zones, max 3 trades a day.
// Brakes in both modes: stop for the day after 2 losses. In aggressive mode the risk drops to 2% by itself
// when the account is 20% or more below its highest balance (its "peak"), until it makes a new high.
const store = require('./store');
const { CONTRACT } = require('./strategy');

const DEFAULT = { balance: 100, peak: 100, type: 'standard', mode: 'normal', aggrRisk: 3, understood: false, autoBalance: true };
const r2 = (x) => Math.round(x * 100) / 100;

async function get() {
  return { ...DEFAULT, ...((await store.getSetting('account', {})) || {}) };
}

function effective(a) {
  const aggressive = a.mode === 'aggressive';
  const drawdownPct = a.peak > 0 ? Math.max(0, r2((1 - a.balance / a.peak) * 100)) : 0;
  const brake = aggressive && a.balance <= a.peak * 0.8;
  const riskPct = !aggressive ? 1 : brake ? 2 : a.aggrRisk;
  return {
    ...a, aggressive, drawdownPct, brake, riskPct, contract: CONTRACT[a.type] || 100,
    maxTrades: aggressive ? 3 : 2, maxLosses: 2, entryTf: aggressive ? 'M15' : 'H1',
    riskAmount: r2(a.balance * riskPct / 100),
    brakeNote: brake
      ? `Brake ON: your account is ${drawdownPct}% below its peak of $${r2(a.peak)}, so risk is cut to 2% until it recovers.`
      : aggressive ? `Brake: if the balance falls to $${r2(a.peak * 0.8)} (20% below the peak), risk drops to 2% by itself.` : '',
  };
}

async function save(body) {
  const cur = await get();
  const next = { ...cur };
  if (body.balance !== undefined) {
    const b = Number(body.balance);
    if (!(b > 0) || b > 1e7) throw new Error('Enter your balance in US dollars (for a Cent account: USC ÷ 100)');
    next.balance = r2(b);
  }
  if (body.resetPeak) next.peak = next.balance;
  if (body.type) next.type = body.type === 'cent' ? 'cent' : 'standard';
  if (body.aggrRisk !== undefined) next.aggrRisk = Math.min(5, Math.max(3, Math.round(Number(body.aggrRisk) || 3)));
  if (body.autoBalance !== undefined) next.autoBalance = body.autoBalance !== false && body.autoBalance !== 'false';
  if (body.mode) {
    if (body.mode === 'aggressive') {
      if (!(body.understood === true || body.understood === 'true' || cur.understood)) throw new Error('Tick "I understand the losing-streak risk" first');
      next.mode = 'aggressive'; next.understood = true;
    } else next.mode = 'normal';
  }
  next.peak = r2(Math.max(next.peak || 0, next.balance));
  await store.setSetting('account', next);
  return effective(next);
}

// Called when a trade taken from a signal is closed: adds the profit or loss to the balance.
async function applyPnl(pnl) {
  const a = await get();
  if (!a.autoBalance || !Number.isFinite(pnl)) return effective(a);
  a.balance = r2(Math.max(0.01, a.balance + pnl));
  a.peak = r2(Math.max(a.peak, a.balance));
  await store.setSetting('account', a);
  return effective(a);
}

// Losing streak maths shown next to the mode switch: balance left after N losses in a row.
function streakTable(risks = [1, 2, 3, 4, 5], streaks = [3, 5, 8, 10]) {
  return risks.map((r) => ({ risk: r, rows: streaks.map((n) => ({ losses: n, left: r2(Math.pow(1 - r / 100, n) * 100), down: r2((1 - Math.pow(1 - r / 100, n)) * 100) })) }));
}

module.exports = { get, effective, save, applyPnl, streakTable, current: async () => effective(await get()) };
