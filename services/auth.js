// Website login: bcrypt-hashed users (MongoDB, or the local file when MongoDB is off), a signed
// session cookie (HttpOnly, SameSite=Lax, Secure on HTTPS), first-run admin setup protected by a
// one-time code printed in the server log, and login rate limiting.
// The MT5 robot endpoints (/api/ea/...) keep using their own secret token.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const store = require('./store');

const COOKIE = 'gc_session';
const SHORT = 12 * 3600, LONG = 30 * 24 * 3600; // seconds
let secret = null;
let setupCode = null;

async function init() {
  secret = process.env.SESSION_SECRET || (await store.getSetting('sessionSecret', null));
  if (!secret) { secret = crypto.randomBytes(32).toString('hex'); await store.setSetting('sessionSecret', secret); }
  if (secret.length < 32) console.warn('[auth] SESSION_SECRET is short: use at least 32 random characters.');
  if (await store.countUsers()) return;
  // Optional: create the first admin from .env (ADMIN_USER / ADMIN_PASSWORD), otherwise use the setup page.
  if (process.env.ADMIN_PASSWORD) {
    await store.createUser({ username: process.env.ADMIN_USER || 'admin', name: process.env.ADMIN_USER || 'admin', passwordHash: await bcrypt.hash(process.env.ADMIN_PASSWORD, 12) });
    console.log(`[auth] Created the admin login "${process.env.ADMIN_USER || 'admin'}" from .env. You can now remove ADMIN_PASSWORD from .env.`);
    return;
  }
  setupCode = crypto.randomBytes(4).toString('hex').toUpperCase();
  console.log('\n==============================================================');
  console.log(`  FIRST RUN: open the website and create your login at /setup`);
  console.log(`  One-time setup code: ${setupCode}`);
  console.log('==============================================================\n');
}
const needsSetup = () => !!setupCode;

// ---- signed cookie ----
const b64 = (s) => Buffer.from(s).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', secret).update(data).digest('base64url');
function makeToken(user, remember) {
  const payload = b64(JSON.stringify({ u: user.username, v: user.sessionVersion || 1, exp: Math.floor(Date.now() / 1000) + (remember ? LONG : SHORT) }));
  return `${payload}.${sign(payload)}`;
}
function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
async function userFromCookieHeader(header) {
  if (!secret) return null;
  const tok = parseCookies(header)[COOKIE];
  if (!tok || !tok.includes('.')) return null;
  const [payload, sig] = tok.split('.');
  const good = sign(payload);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  let p; try { p = JSON.parse(Buffer.from(payload, 'base64url').toString()); } catch { return null; }
  if (!p.exp || p.exp < Date.now() / 1000) return null;
  const u = await store.findUser(p.u);
  if (!u || (u.sessionVersion || 1) !== p.v) return null;
  return { username: u.username, name: u.name || u.username, role: u.role };
}
function setCookie(req, res, token, maxAge) {
  const secure = req.secure || process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false';
  res.append('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`);
}

// ---- rate limit: 5 failed tries per 15 minutes per IP ----
const fails = new Map();
const WINDOW = 15 * 60e3, MAX = 5;
function limited(ip) {
  const f = fails.get(ip);
  if (!f) return 0;
  if (Date.now() - f.first > WINDOW) { fails.delete(ip); return 0; }
  return f.n >= MAX ? Math.ceil((f.first + WINDOW - Date.now()) / 60e3) : 0;
}
function fail(ip) { const f = fails.get(ip); if (!f || Date.now() - f.first > WINDOW) fails.set(ip, { n: 1, first: Date.now() }); else f.n++; }

const PUBLIC = [/^\/login$/, /^\/setup$/, /^\/logout$/, /^\/api\/ea\//, /^\/css\//, /^\/img\//, /^\/health$/];
const validPassword = (p) => typeof p === 'string' && p.length >= 10;
const safeNext = (n) => (typeof n === 'string' && /^\/[^/\\]/.test(n) ? n : '/');

// Express middleware: every page and API needs a login, except the public paths above.
function guard() {
  return async (req, res, next) => {
    if (PUBLIC.some((r) => r.test(req.path))) return next();
    // Same-origin check for anything that changes data (protects the session cookie from other sites).
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.get('origin') || req.get('referer');
      if (origin) { try { if (new URL(origin).host !== req.get('host')) return res.status(403).json({ error: 'Cross-site request blocked' }); } catch { return res.status(403).json({ error: 'Bad origin' }); } }
    }
    if (needsSetup()) return req.path.startsWith('/api/') ? res.status(401).json({ error: 'Create your login first at /setup' }) : res.redirect('/setup');
    const user = await userFromCookieHeader(req.get('cookie'));
    if (user) { req.user = user; res.locals.user = user; return next(); }
    if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io')) return res.status(401).json({ error: 'Please log in' });
    res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
  };
}

function routes(app) {
  const render = (res, view, extra) => res.render(view, { layout: 'auth-layout', title: view === 'setup' ? 'Create your login' : 'Log in', error: null, values: {}, ...extra });
  app.get('/login', async (req, res) => {
    if (needsSetup()) return res.redirect('/setup');
    if (await userFromCookieHeader(req.get('cookie'))) return res.redirect(safeNext(req.query.next));
    render(res, 'login', { next: safeNext(req.query.next), notice: req.query.out ? 'You are logged out.' : req.query.changed ? 'Password changed. Please log in again.' : null });
  });
  app.post('/login', async (req, res) => {
    const ip = req.ip;
    const next = safeNext(req.body.next);
    const wait = limited(ip);
    if (wait) return res.status(429), render(res, 'login', { next, error: `Too many failed attempts. Try again in ${wait} minute${wait > 1 ? 's' : ''}.`, values: { username: req.body.username } });
    const u = await store.findUser(req.body.username);
    const ok = u && await bcrypt.compare(String(req.body.password || ''), u.passwordHash);
    if (!ok) { fail(ip); await new Promise((r) => setTimeout(r, 400)); return res.status(401), render(res, 'login', { next, error: 'Wrong username or password.', values: { username: req.body.username } }); }
    fails.delete(ip);
    await store.updateUser(u.username, { lastLoginAt: new Date() });
    const remember = !!req.body.remember;
    setCookie(req, res, makeToken(u, remember), remember ? LONG : SHORT);
    res.redirect(next);
  });
  app.get('/setup', (req, res) => (needsSetup() ? render(res, 'setup', {}) : res.redirect('/login')));
  app.post('/setup', async (req, res) => {
    if (!needsSetup()) return res.redirect('/login');
    const ip = req.ip, b = req.body, values = { username: b.username, name: b.name };
    const wait = limited(ip);
    if (wait) return render(res, 'setup', { error: `Too many attempts. Try again in ${wait} minutes.`, values });
    if (String(b.code || '').trim().toUpperCase() !== setupCode) { fail(ip); return render(res, 'setup', { error: 'The setup code is not right. Copy it from the server log (pm2 logs gold-coach).', values }); }
    if (!/^[a-z0-9._-]{3,32}$/i.test(b.username || '')) return render(res, 'setup', { error: 'Username: 3 to 32 letters, numbers, dots, dashes or underscores.', values });
    if (!validPassword(b.password)) return render(res, 'setup', { error: 'Password must be at least 10 characters.', values });
    if (b.password !== b.password2) return render(res, 'setup', { error: 'The two passwords do not match.', values });
    const u = await store.createUser({ username: b.username, name: (b.name || b.username).slice(0, 40), passwordHash: await bcrypt.hash(b.password, 12) });
    setupCode = null;
    console.log(`[auth] Admin login "${u.username}" created.`);
    setCookie(req, res, makeToken(u, false), SHORT);
    res.redirect('/guides');
  });
  app.all('/logout', (req, res) => { setCookie(req, res, '', 0); res.redirect('/login?out=1'); });
  // Account: change password, log out every device.
  app.post('/api/me/password', async (req, res) => {
    const u = await store.findUser(req.user.username);
    if (!u || !(await bcrypt.compare(String(req.body.current || ''), u.passwordHash))) return res.status(400).json({ error: 'Your current password is not right.' });
    if (!validPassword(req.body.password)) return res.status(400).json({ error: 'New password must be at least 10 characters.' });
    await store.updateUser(u.username, { passwordHash: await bcrypt.hash(req.body.password, 12), $inc: { sessionVersion: 1 } });
    setCookie(req, res, '', 0);
    res.json({ ok: true });
  });
  app.post('/api/me/logout-all', async (req, res) => {
    await store.updateUser(req.user.username, { $inc: { sessionVersion: 1 } });
    setCookie(req, res, '', 0);
    res.json({ ok: true });
  });
  app.get('/api/me', (req, res) => res.json(req.user));
}

// Socket.IO: same cookie.
function socketGuard() {
  return async (socket, next) => {
    const u = await userFromCookieHeader(socket.handshake.headers.cookie).catch(() => null);
    return u ? next() : next(new Error('unauthorized'));
  };
}

module.exports = { init, guard, routes, socketGuard, needsSetup };
