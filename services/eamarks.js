// Chart marks for the MT5 robot. The robot sends its own closed candles (broker prices and broker times),
// we analyse them with the ACTIVE strategy's rules and answer with simple drawing objects, one per line:
//   o=TXT|time|price|r,g,b|text|above(1)/below(0)
//   o=ARW|time|price|r,g,b|up(1)/down(0)
//   o=LVL|time|price|r,g,b|style(0 solid,2 dash)|width|label      (line from time to the right edge)
//   o=BOX|time1|price1|time2|price2|r,g,b|label                   (time2 = 0: to the right edge)
//   o=TL|time1|price1|time2|price2|r,g,b|style|width|label          (sloped line, extended right; robot v1.3+)
// Signal prices from the website feed are shifted by (broker price - website price) so they sit on the MT5 chart.
const NCI = require('./nci');
const BFX = require('./bravefx');
const A = require('./analysis');
const LAB = require('./lab');
const md = require('./marketData');
const store = require('./store');
const signals = require('./signals');

const C = {
  maru: '38,166,154', smaru: '0,200,140', pinbar: '70,130,230', doji: '220,70,70', gold: '226,160,40',
  kl: '255,120,60', recent: '150,100,230', brt: '40,170,220', poi: '230,170,0', imb: '220,80,160', range: '140,140,150',
  up: '38,166,154', down: '230,70,70', entry: '90,90,90', htf: '255,150,0',
};
const clean = (s) => String(s).replace(/[|\r\n]/g, ' ');
const r = (x, d) => Number(x).toFixed(d);
const TF_SECS = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400 };

function parseBars(s) {
  return String(s || '').split(';').map((x) => x.split(',').map(Number)).filter((a) => a.length >= 5 && a.every(Number.isFinite))
    .map(([time, open, high, low, close]) => ({ time, open, high, low, close }));
}

let last = null; // last chart-marks request, shown on the MT5 robot page

async function build(f) {
  const res = await buildInner(f);
  last = { at: Math.floor(Date.now() / 1000), tf: String(f.tf || ''), bars: String(f.bars || '').split(';').length, objects: (res.match(/\no=/g) || []).length };
  return res;
}

async function buildInner(f) {
  const bars = parseBars(f.bars).slice(-1500);
  const tf = String(f.tf || 'M15').toUpperCase();
  const digits = Math.min(5, Math.max(0, Number(f.digits) || 2));
  const showCandles = f.candles !== '0';
  const out = ['ok=1'];
  if (bars.length < 80) { out.push('note=Not enough candles on this chart yet.'); return out.join('\n') + '\n'; }
  const strategy = LAB.byId(await store.getSetting('strategy', 'gtp'));
  out.push(`strategy=${clean(strategy.name)}`);
  const last = bars[bars.length - 1];
  const P = (x) => r(x, digits);
  const o = (...a) => out.push('o=' + a.map(clean).join('|'));
  const st = signals.publicState();
  const eaPx = Number(f.price) || last.close;
  const shift = st.price ? eaPx - st.price : 0;

  if (strategy.type === 'nci') {
    const X = NCI.analyse(bars);
    const s = X.st[bars.length - 1];
    const from = Math.max(50, bars.length - (Number(f.count) || 150));
    const NAME = { maru: 'M', smaru: 'SM', pinbar: 'P', doji: 'D' };
    for (let i = from; i < bars.length; i++) {
      const k = X.K[i], b = bars[i];
      if (showCandles && NAME[k.type]) o('TXT', b.time, P(k.dir === 'down' ? b.high : b.low), C[k.type], NAME[k.type], k.dir === 'down' ? 1 : 0);
      const ps = X.st[i];
      if (ps && ps.patUp) { o('ARW', b.time, P(b.low), C.gold, 1); o('TXT', b.time, P(b.low - (k.med || k.range) * 0.9), C.gold, ps.patUp.code, 0); }
      if (ps && ps.patDown) { o('ARW', b.time, P(b.high), C.gold, 0); o('TXT', b.time, P(b.high + (k.med || k.range) * 0.9), C.gold, ps.patDown.code, 1); }
    }
    X.events.filter((e) => e.i >= from).forEach((e) => {
      const b = bars[e.i];
      const tc = e.ev.find((x) => x.startsWith('trend change'));
      if (tc) o('TXT', b.time, P(b.high + (X.K[e.i].med || 1) * 1.8), tc.endsWith('up') ? C.up : C.down, tc.endsWith('up') ? 'TREND UP' : 'TREND DOWN', 1);
      else if (e.ev.some((x) => x.startsWith('valid breakout'))) o('TXT', b.time, P(b.high + (X.K[e.i].med || 1) * 1.8), C.recent, 'VB', 1);
      else if (e.ev.some((x) => x.startsWith('fake breakout'))) o('TXT', b.time, P(b.high + (X.K[e.i].med || 1) * 1.8), C.down, 'FBO', 1);
    });
    if (s) {
      // Higher-timeframe trend from the website's own data (direction only), to label CKL / UKL.
      let htf = null, htfName = tf === 'M15' || tf === 'M5' || tf === 'M30' ? 'H1' : 'H4';
      try {
        const hb = (await md.getCandles(htfName === 'H1' ? '1h' : '4h')).candles;
        const HX = NCI.analyse(hb);
        htf = HX.st[hb.length - 1];
      } catch { /* website data unavailable: no label */ }
      const agree = htf && htf.trend === s.trend;
      o('LVL', s.klTime || last.time, P(s.kl), C.kl, 0, 2, `KL ${s.trend === 'up' ? 'up' : 'down'}${htf ? (agree ? ' (CKL)' : ` (UKL: against ${htfName})`) : ''}`);
      o('LVL', s.recentTime || last.time, P(s.recent), C.recent, 2, 1, s.trend === 'up' ? 'Recent high' : 'Recent low');
      if (s.brt) o('LVL', s.brtTime || last.time, P(s.brt), C.brt, 2, 1, 'BRT');
      if (s.poi) o('BOX', s.poi.time, P(s.poi.high), 0, P(s.poi.low), C.poi, 'POI');
      if (s.imb) o('BOX', s.imb.time, P(s.imb.high), 0, P(s.imb.low), C.imb, 'IMB');
      if (s.range) o('BOX', s.range.time, P(s.range.high), 0, P(s.range.low), C.range, `RANGE (${s.range.kind}): skip`);
      // Market cycle end zone of the higher timeframe (website prices, shifted to the broker's).
      if (htf && !agree) {
        const cyc = NCI.cycleEnd(htf, s.trend, st.price || last.close);
        if (cyc) o('LVL', last.time, P(cyc.price + shift), C.htf, 2, 1, `${htfName} ${cyc.name}: cycle end`);
      }
      out.push(`summary=${clean(`${tf} trend ${s.trend}${htf ? `, ${htfName} ${htf.trend}` : ''}. KL ${P(s.kl)}${s.range ? '. In a range: skip' : ''}`)}`);
    }
  } else if (strategy.type === 'bravefx') {
    // BraveFx: HH/HL/LH/LL labels, trend lines + channels, 3-touch S/R zones, chart patterns, reversal candles.
    const ov = BFX.overlay(bars, { setups: strategy.rules.setups, count: Number(f.count) || 150 });
    ov.labels.forEach((p) => o('TXT', p.time, P(p.price), p.type === 'high' ? C.down : C.up, p.label, p.type === 'high' ? 1 : 0));
    ov.lines.forEach((l) => o('TL', l.t1, P(l.p1), l.t2, P(l.p2), l.kind === 'trend' ? (l.d === 'up' ? C.up : C.down) : C.recent, l.kind === 'trend' ? 0 : 2, l.kind === 'trend' ? 2 : 1, l.kind === 'trend' ? `${l.d === 'up' ? 'Up' : 'Down'} trend line (${l.touches} touches)` : 'Channel'));
    ov.levels.forEach((l) => o('LVL', l.time, P(l.price), l.kind === 'support' ? C.up : C.down, 2, 1, `${l.kind === 'support' ? 'S' : 'R'} ${l.touches}x`));
    if (showCandles) ov.candles.slice(-20).forEach((c) => { const b = bars.find((x) => x.time === c.time); if (b) o('TXT', c.time, P(c.d === 'up' ? b.low : b.high), C.gold, c.code.replace('↑', '+').replace('↓', '-'), c.d === 'up' ? 0 : 1); });
    ov.patterns.slice(-4).forEach((p) => { o('BOX', p.t1, P(p.hi), p.t2, P(p.lo), C.brt, p.name); o('ARW', p.time, P(p.d === 'up' ? p.lo : p.hi), C.gold, p.d === 'up' ? 1 : 0); });
    out.push(`summary=${clean(`${tf} structure ${ov.trend}. ${ov.lines.filter((l) => l.kind === 'trend').length} trend line(s), ${ov.levels.length} S/R zone(s)`)}`);
  } else {
    // Gold Trend Pullback / breakout: structure labels and support / resistance, like the Live chart.
    const ms = A.marketStructure(bars, 3);
    ms.points.slice(-16).forEach((p) => o('TXT', p.time, P(p.price), p.type === 'high' ? C.down : C.up, p.label, p.type === 'high' ? 1 : 0));
    A.supportResistance(bars, { depth: 3, maxLevels: 6 }).levels.forEach((l) => o('LVL', bars[Math.max(0, bars.length - 120)].time, P(l.price), l.kind === 'support' ? C.up : C.down, 2, 1, `${l.kind === 'support' ? 'S' : 'R'} ${l.touches}x`));
    out.push(`summary=${clean(`${tf} structure ${ms.bias}`)}`);
  }

  // The live signal or the zone to watch (from the website), moved onto the broker's prices.
  const sig = st.signal;
  if (sig && (st.status === 'BUY_NOW' || st.status === 'SELL_NOW' || st.status === 'IN_TRADE')) {
    const up = sig.direction === 'BUY';
    const e = sig.entry + shift;
    o('LVL', last.time, P(e), C.entry, 0, 1, `${sig.direction} entry (signal)`);
    o('LVL', last.time, P(up ? e - sig.stopDist : e + sig.stopDist), C.down, 0, 2, 'SL');
    o('LVL', last.time, P(up ? e + sig.stopDist * (sig.rr || 2) : e - sig.stopDist * (sig.rr || 2)), C.up, 0, 2, `TP (${sig.rr || 2}R)`);
  } else if (st.status === 'GET_READY' && st.zones && st.zones[0]) {
    const z = st.zones[0];
    o('BOX', last.time, P(z.high + shift), 0, P(z.low + shift), C.gold, `Watch zone: ${z.reasons.join(', ')}`);
  }
  out.push(`status=${clean(st.status || '')}`, `shift=${r(shift, 2)}`);
  return out.join('\n') + '\n';
}

module.exports = { build, parseBars, TF_SECS, lastInfo: () => last };
