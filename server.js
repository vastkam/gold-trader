require('dotenv').config();
if (process.argv.includes('--demo')) process.env.DATA_PROVIDER = 'demo';
const path = require('path');
const http = require('http');
const express = require('express');
const expressLayouts = require('express-ejs-layouts');
const { Server } = require('socket.io');

const md = require('./services/marketData');
const store = require('./services/store');
const signals = require('./services/signals');
require('./services/autotrade'); // MT5 robot bridge (registers the trade-manager command hook)

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.set('trust proxy', 1); // behind nginx / a reverse proxy
app.disable('x-powered-by');

// Website login (see services/auth.js). The MT5 robot endpoints (/api/ea/...) use their own secret token.
const auth = require('./services/auth');
io.use(auth.socketGuard());

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(expressLayouts);
app.set('layout', 'layout');
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.get('/health', (req, res) => res.json({ ok: true }));
app.use('/css', express.static(path.join(__dirname, 'public/css')));
app.use('/img', express.static(path.join(__dirname, 'public/img')));
app.use(auth.guard());
auth.routes(app);
app.use(express.static(path.join(__dirname, 'public')));
app.use('/vendor/lightweight-charts.js', express.static(path.join(__dirname, 'node_modules/lightweight-charts/dist/lightweight-charts.standalone.production.js')));
app.use((req, res, next) => {
  res.locals.provider = md.providerName();
  res.locals.usingMongo = store.usingMongo();
  res.locals.user = req.user || null;
  res.locals.path = req.path;
  next();
});

const apiRouter = require('./routes/api');
app.use('/api', apiRouter);
app.use('/', require('./routes/pages'));
app.use((req, res) => res.status(404).render('disclaimer', { title: 'Not found', page: '' }));

// Live price loop: poll the provider and push every tick to all browsers.
let lastTick = null;
async function poll() {
  const tick = await md.getPrice();
  if (tick && tick.price) {
    lastTick = tick;
    io.emit('tick', tick);
    signals.onTick(tick);
  }
}
io.on('connection', (socket) => {
  if (lastTick) socket.emit('tick', lastTick);
  socket.emit('hello', { provider: md.providerName(), pollSeconds: md.pollSeconds() });
  socket.emit('signals:state', signals.publicState());
});

const PORT = Number(process.env.PORT || 3000);
(async () => {
  await store.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/gold_coach');
  await auth.init();
  await require('./services/cnii').load(store).catch(() => {}); // CNII's last tuned settings
  server.listen(PORT, () => {
    console.log(`Gold coach running on http://localhost:${PORT}  (data: ${md.providerName()}, live poll every ${md.pollSeconds()}s)`);
  });
  await md.getCandles('15min').catch(() => {}); // warms the cache / demo generator
  signals.start(io);
  require('./services/briefing').start(io); // weekday market briefings + grading
  // Daily evidence check in the Strategy Lab (real data only).
  const pick = () => apiRouter.autoPick().catch((e) => console.warn('[lab auto]', e.message));
  setTimeout(pick, 120e3);
  // CNII re-tunes once a day on the latest ~2 months of M15 candles (the Lab run does it).
  const tuneCnii = () => apiRouter.labResult().catch((e) => console.warn('[cnii]', e.message));
  setTimeout(tuneCnii, 30e3);
  setInterval(tuneCnii, 3 * 3600e3);
  setInterval(pick, 24 * 3600e3);
  poll();
  setInterval(poll, md.pollSeconds() * 1000);
})();
