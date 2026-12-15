// Auto-trading bridge for the MT5 robot (Expert Advisor "GoldCoachEA").
//
// The robot runs inside YOUR MetaTrader 5, already logged in to your Exness account. Your MT5 password never
// comes to this website. Every few seconds the robot calls POST /api/ea/poll with a secret token. The website
// answers with: is auto-trading on, the current risk %, a signal to take (if any), and trade-manager commands
// (move stop to break-even, trail, close early). The robot places the orders itself and reports back.
//
// The robot talks in simple "key=value" lines instead of JSON, because MQL5 has no built-in JSON parser.
const crypto = require('crypto');
const store = require('./store');
const signals = require('./signals');
const ACC = require('./account');
const notify = require('./notify');
const NEWS = require('./news');

const DEFAULT = {
  enabled: false, // kill switch: no new trades when off (open trades are still managed)
  allowLive: false, // real-money accounts are refused unless this is on (and the robot's own AllowRealAccount input)
  manage: { be: true, trail: true, exit: true, weekend: true },
  tokenHash: null, tokenHint: null, tokenCreatedAt: null,
};
const rt = { last: null, events: [], cmds: new Map(), missing: new Map(), lastBalance: null };

const sha = (x) => crypto.createHash('sha256').update(String(x)).digest('hex');
const now = () => Math.floor(Date.now() / 1000);
function event(text, level = 'info') {
  rt.events.unshift({ at: now(), text, level });
  rt.events = rt.events.slice(0, 50);
}

async function cfg() {
  const c = (await store.getSetting('autotrade', {})) || {};
  return { ...DEFAULT, ...c, manage: { ...DEFAULT.manage, ...(c.manage || {}) } };
}
async function saveCfg(body) {
  const c = await cfg();
  if (body.enabled !== undefined) c.enabled = body.enabled === true || body.enabled === 'true';
  if (body.allowLive !== undefined) {
    const on = body.allowLive === true || body.allowLive === 'true';
    if (on && body.confirm !== 'REAL MONEY') throw new Error('Type REAL MONEY to allow real-money accounts');
    c.allowLive = on;
  }
  if (body.manage) ['be', 'trail', 'exit', 'weekend'].forEach((k) => { if (body.manage[k] !== undefined) c.manage[k] = body.manage[k] === true || body.manage[k] === 'true'; });
  await store.setSetting('autotrade', c);
  event(`Settings changed: auto-trading ${c.enabled ? 'ON' : 'OFF'}, real accounts ${c.allowLive ? 'allowed' : 'blocked'}`);
  return publicCfg(c);
}
function publicCfg(c) {
  const { tokenHash, ...rest } = c;
  return { ...rest, hasToken: !!tokenHash };
}

// A new token is shown once. Only its hash is stored, so a leaked database does not leak the token.
async function newToken() {
  const token = 'gc_' + crypto.randomBytes(24).toString('base64url');
  const c = await cfg();
  c.tokenHash = sha(token); c.tokenHint = token.slice(0, 6) + '…' + token.slice(-4); c.tokenCreatedAt = now();
  await store.setSetting('autotrade', c);
  event('New robot token created (the old one stopped working)');
  return { token, hint: c.tokenHint };
}
async function revokeToken() {
  const c = await cfg();
  c.tokenHash = null; c.tokenHint = null; c.enabled = false;
  await store.setSetting('autotrade', c);
  event('Robot token revoked and auto-trading switched off', 'warn');
  return publicCfg(c);
}
async function checkToken(header) {
  const m = /^Bearer\s+(\S+)$/i.exec(header || '');
  const c = await cfg();
  if (!m || !c.tokenHash) return false;
  const a = Buffer.from(sha(m[1])), b = Buffer.from(c.tokenHash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Trade manager -> robot. Called by services/signals.js when it would alert you to act on a robot trade.
signals.setCommandHook(async (t, cmd) => {
  const c = await cfg();
  if (!c.manage[cmd.kind]) return;
  const list = rt.cmds.get(t.eaTicket) || [];
  list.push(cmd.action === 'MOVE_SL' ? `MOVE_SL|${t.eaTicket}|${cmd.sl}` : `CLOSE|${t.eaTicket}|${cmd.reason || 'manager'}`);
  rt.cmds.set(t.eaTicket, list);
  event(`Command queued for ticket ${t.eaTicket}: ${cmd.action === 'MOVE_SL' ? `move stop to ${cmd.sl}` : `close (${cmd.reason})`}`);
});

const num = (v) => (v === undefined || v === '' ? null : Number(v));
const arr = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const toUsd = (amount, currency) => (currency === 'USC' ? amount / 100 : amount);

// Heartbeat + signal check. Returns key=value lines.
async function poll(f) {
  const c = await cfg();
  const positions = arr(f.pos).map((p) => {
    const [ticket, type, volume, open, sl, tp, profit] = String(p).split('|');
    return { ticket, type, volume: Number(volume), open: Number(open), sl: Number(sl), tp: Number(tp), profit: Number(profit) };
  });
  const isReal = f.trade_mode === 'real';
  rt.last = {
    at: now(), login: String(f.login || ''), server: String(f.server || ''), company: String(f.company || ''), tradeMode: String(f.trade_mode || ''),
    balance: num(f.balance), equity: num(f.equity), currency: String(f.currency || ''), symbol: String(f.symbol || ''), version: String(f.ea_version || ''),
    allowRealInput: f.allow_real === '1', connected: f.connected !== '0', algo: f.algo !== '0', positions,
  };

  // 1) Keep the website's balance in step with MT5 (so lot sizes, the peak and the 20% brake are right).
  if (rt.last.balance !== null && ['USD', 'USC'].includes(rt.last.currency)) {
    const usd = Math.round(toUsd(rt.last.balance, rt.last.currency) * 100) / 100;
    const acct = await ACC.current();
    const type = rt.last.currency === 'USC' ? 'cent' : 'standard';
    if (Math.abs(acct.balance - usd) >= 0.01 || acct.type !== type) {
      await ACC.save({ balance: usd, type });
      await signals.refreshAccount();
    }
  }

  // 2) Sync open robot trades with the journal (stop moved on MT5, or position closed).
  const journal = await store.listTrades();
  const openEa = journal.filter((t) => t.status === 'open' && t.eaTicket);
  for (const t of openEa) {
    const p = positions.find((x) => x.ticket === t.eaTicket);
    if (p) {
      rt.missing.delete(t.eaTicket);
      if (p.sl && Math.abs(p.sl - t.stop) >= 0.01) await store.updateTrade(String(t._id), { stop: p.sl, initialStop: t.initialStop ?? t.stop });
      if (p.tp && Math.abs(p.tp - t.target) >= 0.01) await store.updateTrade(String(t._id), { target: p.tp });
    } else {
      const since = rt.missing.get(t.eaTicket) || now();
      rt.missing.set(t.eaTicket, since);
      // The robot normally reports the close itself (POST /api/ea/closed, also after a restart via journal_open).
      // This is only a fallback if the robot cannot find the close in its history.
      if (now() - since > 300 && signals.price) {
        await store.updateTrade(String(t._id), { exit: signals.price, notes: `${t.notes || ''} [closed on MT5; exit price estimated from the live feed]` });
        rt.missing.delete(t.eaTicket);
        event(`Ticket ${t.eaTicket} is no longer open on MT5. Marked closed at about ${signals.price}.`, 'warn');
      }
    }
  }

  // 3) Answer.
  const acct = await ACC.current();
  const st = signals.publicState();
  const lines = [`ok=1`, `server_time=${now()}`, `enabled=${c.enabled ? 1 : 0}`, `allow_live=${c.allowLive ? 1 : 0}`, `risk_pct=${acct.riskPct}`, `status=${st.status}`, `mode=${acct.mode}`];
  const openTickets = (await store.listTrades()).filter((t) => t.status === 'open' && t.eaTicket).map((t) => t.eaTicket);
  if (openTickets.length) lines.push(`journal_open=${openTickets.join(',')}`);
  const nw = NEWS.check();
  let msg = '';
  if (isReal && !c.allowLive) msg = 'Real-money account: blocked on the website (Auto-trade page).';
  else if (!c.enabled) msg = 'Auto-trading is OFF on the website.';
  else if (nw.blocked) msg = `News blackout: ${nw.detail}`;
  const s = st.signal;
  const actionable = s && (st.status === 'BUY_NOW' || st.status === 'SELL_NOW') && !s.blocked;
  const taken = s && journal.some((t) => t.signalId === s.id);
  if (!msg && actionable && !taken && !(s.simulated && isReal)) {
    lines.push(`signal_id=${s.id}`, `action=${s.direction}`, `entry=${s.entry}`, `stop_dist=${s.stopDist}`, `rr=${s.rr}`, `max_drift=${s.maxDrift}`, `valid_until=${s.validUntil}`, `simulated=${s.simulated ? 1 : 0}`, `tf=${s.tf || 'H1'}`);
  }
  if (!msg) msg = actionable ? (taken ? 'Signal already taken.' : `${s.direction} signal live.`) : st.headline || '';
  lines.push(`message=${String(msg).replace(/[\r\n=]/g, ' ').slice(0, 200)}`);
  for (const [ticket, list] of rt.cmds) {
    if (positions.some((p) => p.ticket === ticket)) list.forEach((cmd) => lines.push(`cmd=${cmd}`));
    rt.cmds.delete(ticket);
  }
  if (rt.closeAll) { lines.push('cmd=CLOSE_ALL|0|website'); rt.closeAll = false; }
  return lines.join('\n') + '\n';
}

async function opened(f) {
  // Idempotent: the robot re-sends reports it could not deliver, so ignore a ticket we already have.
  const dup = (await store.listTrades()).find((x) => x.eaTicket && x.eaTicket === String(f.ticket || ''));
  if (dup) return `ok=1\njournal_id=${dup._id}\nduplicate=1\n`;
  const s = signals.signal;
  const currency = String(f.currency || rt.last?.currency || 'USD');
  const t = await store.addTrade({
    direction: f.direction === 'SELL' ? 'SELL' : 'BUY', entry: num(f.price), stop: num(f.sl), target: num(f.tp), lots: num(f.volume),
    contract: currency === 'USC' ? 1 : 100, timeframe: (s && s.tf === 'M15') ? '15min' : '1h',
    isPaper: f.trade_mode !== 'real', source: 'signal', signalId: String(f.signal_id || ''), eaTicket: String(f.ticket || ''),
    rulesFollowed: ['session', 'htf', 'structure', 'zone', 'trigger', 'rr', 'size'],
    notes: `Opened by the MT5 robot (${f.trade_mode || '?'} account, ${f.symbol || ''}).${s && s.id === f.signal_id ? ` Signal: ${s.confluences.join(', ')}; ${s.pattern}` : ''}`,
  });
  event(`Robot opened ${f.direction} ${f.volume} ${f.symbol || ''} @ ${f.price} · SL ${f.sl} · TP ${f.tp} · ticket ${f.ticket}`, 'trade');
  notify.telegram(`🤖 Robot opened GOLD ${f.direction} ${f.volume} lots @ ${f.price}\nSL ${f.sl} · TP ${f.tp}\n${f.trade_mode === 'real' ? 'REAL MONEY' : 'Demo'} account`);
  await signals.refreshTrades();
  signals.emitState();
  return `ok=1\njournal_id=${t._id}\n`;
}

async function closed(f) {
  const t = (await store.listTrades()).find((x) => x.status === 'open' && x.eaTicket === String(f.ticket));
  event(`Robot reports ticket ${f.ticket} closed @ ${f.price} (profit ${f.profit} ${rt.last?.currency || ''})${t ? '' : ' (not in the journal)'}`, 'trade');
  if (t) {
    await store.updateTrade(String(t._id), { exit: num(f.price), notes: `${t.notes || ''} [MT5 profit: ${f.profit} ${rt.last?.currency || ''}]` });
    rt.missing.delete(String(f.ticket));
    notify.telegram(`🤖 Robot closed GOLD ${t.direction} @ ${f.price} · profit ${f.profit} ${rt.last?.currency || ''}`);
  }
  await signals.refreshTrades();
  signals.emitState();
  return 'ok=1\n';
}

function robotEvent(f) {
  event(`Robot: ${String(f.text || '').slice(0, 300)}`, f.level === 'error' ? 'error' : 'info');
  return 'ok=1\n';
}

async function status() {
  const c = await cfg();
  const online = rt.last && now() - rt.last.at < 60;
  return { config: publicCfg(c), robot: rt.last, online: !!online, marks: require('./eamarks').lastInfo(), events: rt.events.slice(0, 30), pendingCommands: [...rt.cmds.values()].flat() };
}

function closeAll() { rt.closeAll = true; event('CLOSE ALL requested from the website', 'warn'); }

module.exports = { cfg, saveCfg, newToken, revokeToken, checkToken, poll, opened, closed, robotEvent, status, closeAll };
