// "Gold Trend Pullback" (GTP): the one repeatable strategy this coach teaches.
// 1. Bias from the higher timeframes (D1 + H4) must agree.
// 2. Price pulls back into a zone with at least 2 confluences (S/R, Fibonacci 38.2-61.8%, daily pivot, EMA50).
// 3. A confirmation candle on the entry timeframe (H1) closes in the bias direction.
// 4. Stop = beyond the zone or 1.5 x ATR, whichever is wider. Target = next S/R level, minimum 1:2.
// 5. Risk 1% of the account. Trade only London / New York hours. Max 2 trades a day, stop after 2 losses.

const A = require('./analysis');

const CAT_OFFSET_HOURS = 2; // Zambia, Central Africa Time (UTC+2, no daylight saving)

function sessionInfo(date = new Date()) {
  const catHour = (date.getUTCHours() + CAT_OFFSET_HOURS) % 24 + date.getUTCMinutes() / 60;
  const day = new Date(date.getTime() + CAT_OFFSET_HOURS * 3600e3).getUTCDay();
  const weekend = day === 0 || day === 6;
  // Winter (Nov-Mar) hours in CAT. In summer London/NY each open one hour earlier.
  const london = catHour >= 10 && catHour < 19;
  const newYork = catHour >= 15 && catHour < 24;
  const overlap = london && newYork;
  let name = 'Asian session (quiet for gold)';
  if (overlap) name = 'London + New York overlap (best liquidity)';
  else if (london) name = 'London session';
  else if (newYork) name = 'New York session';
  if (weekend) name = 'Weekend: market closed';
  // Safety windows: the last hour before the daily rollover (23:00-24:00 CAT, spreads widen) and Friday
  // evening from 21:00 CAT (weekend gap risk). Asian hours (00:00-10:00) are already excluded.
  const rollover = catHour >= 23;
  const fridayLate = day === 5 && catHour >= 21;
  if (!weekend && rollover) name += ' (rollover hour: no new trades)';
  if (!weekend && fridayLate && !rollover) name += ' (Friday evening: no new trades)';
  return { catHour: A.round(catHour, 2), london, newYork, overlap, weekend, rollover, fridayLate, name, tradeable: !weekend && (london || newYork) && !rollover && !fridayLate };
}

function candlePattern(c, prev) {
  const body = Math.abs(c.close - c.open);
  const range = c.high - c.low || 1e-9;
  const upper = c.high - Math.max(c.open, c.close);
  const lower = Math.min(c.open, c.close) - c.low;
  const bull = c.close > c.open;
  const bear = c.close < c.open;
  if (prev && bull && prev.close < prev.open && c.close > prev.open && c.open <= prev.close) return { name: 'Bullish engulfing', dir: 'up' };
  if (prev && bear && prev.close > prev.open && c.close < prev.open && c.open >= prev.close) return { name: 'Bearish engulfing', dir: 'down' };
  if (lower > body * 2 && lower > range * 0.55) return { name: 'Bullish pin bar (hammer)', dir: 'up' };
  if (upper > body * 2 && upper > range * 0.55) return { name: 'Bearish pin bar (shooting star)', dir: 'down' };
  if (bull && body > range * 0.6) return { name: 'Strong bullish candle', dir: 'up' };
  if (bear && body > range * 0.6) return { name: 'Strong bearish candle', dir: 'down' };
  return { name: 'No clear signal', dir: null };
}

// Default rules of the Gold Trend Pullback. The Strategy Lab tests variations of these.
const DEFAULT_RULES = { minConf: 2, rrMin: 2, session: 'london_ny', trigger: 'any', atrMult: 1.5, structure: true, htf: 'both' };

function evaluate({ daily, h4, entry, balance = 100, riskPct = 1, at = new Date(), closedOnly = false, rules = {}, triggerBars = null }) {
  // triggerBars: { last, prev } candles from a lower timeframe (M15) used for the entry signal in aggressive mode.
  const R = { ...DEFAULT_RULES, ...rules };
  // closedOnly: the last candle in `entry` is already closed (used by the backtest, so nothing peeks into the future).
  const dTrend = A.trend(daily);
  const h4Trend = A.trend(h4);
  let price = entry.at(-1).close;
  if (triggerBars) price = triggerBars.last.close;
  const atr = A.atr(entry, 14);
  const structure = A.marketStructure(entry, 3);
  const sr = A.supportResistance(h4.slice(-150), { depth: 3, maxLevels: 8 });
  const srEntry = A.supportResistance(entry, { depth: 3, maxLevels: 6 });
  const piv = A.pivots(daily);
  const fib = A.fibonacci(A.marketStructure(h4.slice(-120), 3));
  const ema50 = A.ema(entry, 50).at(-1)?.value;

  let bias = dTrend.direction === h4Trend.direction && dTrend.direction !== 'sideways' ? dTrend.direction
    : h4Trend.direction !== 'sideways' && dTrend.direction === 'sideways' ? h4Trend.direction : null;
  let htfAgree = dTrend.direction === h4Trend.direction && dTrend.direction !== 'sideways';
  if (R.htf === 'h4') { bias = h4Trend.direction !== 'sideways' ? h4Trend.direction : null; htfAgree = !!bias; }

  // Confluences near price (within 0.75 ATR of H1).
  const near = atr * 0.75;
  const side = bias || (h4Trend.direction === 'down' ? 'down' : 'up');
  // For buys a zone must be at or just below price (support, or broken resistance being retested); mirror for sells.
  const rightSide = (lvl) => (side === 'up' ? lvl <= price + 0.25 * atr : lvl >= price - 0.25 * atr);
  const allLevels = [...sr.levels, ...srEntry.levels];
  const confluences = [];
  const zoneLevel = allLevels
    .filter((l) => Math.abs(l.price - price) <= near * 1.5 && rightSide(l.price))
    .sort((a, b) => b.touches - a.touches || a.distance - b.distance)[0];
  if (zoneLevel) confluences.push(`S/R level ${zoneLevel.price} (${zoneLevel.touches} touch${zoneLevel.touches > 1 ? 'es' : ''})`);
  if (fib) {
    const f382 = fib.levels.find((l) => l.ratio === 0.382).price;
    const f618 = fib.levels.find((l) => l.ratio === 0.618).price;
    if (price <= Math.max(f382, f618) + near && price >= Math.min(f382, f618) - near) confluences.push(`Fibonacci golden zone ${Math.min(f382, f618)}-${Math.max(f382, f618)}`);
  }
  if (piv) {
    ['P', 'S1', 'S2', 'R1', 'R2'].forEach((k) => {
      if (Math.abs(piv[k] - price) <= near && rightSide(piv[k])) confluences.push(`Daily pivot ${k} ${piv[k]}`);
    });
  }
  if (ema50 && Math.abs(ema50 - price) <= near && rightSide(ema50)) confluences.push(`H1 EMA50 ${ema50}`);

  const last = triggerBars ? triggerBars.last : closedOnly ? entry.at(-1) : entry.at(-2); // last fully closed candle
  const pattern = triggerBars ? candlePattern(triggerBars.last, triggerBars.prev) : candlePattern(last, closedOnly ? entry.at(-2) : entry.at(-3));
  const session = sessionInfo(at);

  // Build a plan in the bias direction (or the H4 direction when there is no bias, as a "what if").
  const dir = side;
  const levelsSorted = [...sr.levels].sort((a, b) => a.price - b.price);
  const zoneEdge = dir === 'up'
    ? Math.min(price, zoneLevel ? zoneLevel.price : price)
    : Math.max(price, zoneLevel ? zoneLevel.price : price);
  const atrStopDist = R.atrMult * atr;
  const zoneStopDist = Math.abs(price - zoneEdge) + 0.3 * atr;
  const stopDist = A.round(Math.max(atrStopDist, zoneStopDist));
  const stop = A.round(dir === 'up' ? price - stopDist : price + stopDist);
  const nextLevel = dir === 'up'
    ? levelsSorted.find((l) => l.price > price + stopDist)
    : [...levelsSorted].reverse().find((l) => l.price < price - stopDist);
  const minTarget = dir === 'up' ? price + R.rrMin * stopDist : price - R.rrMin * stopDist;
  let target = nextLevel ? nextLevel.price : minTarget;
  const rrRaw = Math.abs(target - price) / stopDist;
  if (rrRaw < R.rrMin) target = minTarget;
  target = A.round(target);
  const rr = A.round(Math.abs(target - price) / stopDist, 2);
  const sizing = positionSize({ balance, riskPct, stopDistance: stopDist });

  const structOk = dir === 'up' ? structure.bias.includes('bullish') : structure.bias.includes('bearish');
  const triggerOk = pattern.dir === dir && (R.trigger !== 'strict' || !/Strong/.test(pattern.name));
  const sessionOk = R.session === 'overlap' ? session.overlap && !session.weekend && !session.fridayLate : session.tradeable;
  const checks = [
    { id: 'htf', label: R.htf === 'h4' ? 'H4 trend is clear' : 'D1 and H4 trends agree', pass: htfAgree, detail: `D1 ${dTrend.direction}, H4 ${h4Trend.direction}` },
    { id: 'structure', label: R.structure ? `H1 structure supports ${dir === 'up' ? 'buys' : 'sells'}` : 'H1 structure (not required by this strategy)', pass: R.structure ? structOk : true, detail: `H1 structure: ${structure.bias}` },
    { id: 'zone', label: `Price is in a zone with ${R.minConf}+ confluences`, pass: confluences.length >= R.minConf, detail: confluences.length ? confluences.join('; ') : 'Price is between levels. Wait for a pullback.' },
    { id: 'trigger', label: `${R.trigger === 'strict' ? 'Engulfing or pin bar' : 'Confirmation candle'} in bias direction (last closed ${triggerBars ? 'M15' : 'H1'})`, pass: triggerOk, detail: pattern.name },
    { id: 'rr', label: `Reward:risk is at least 1:${R.rrMin}`, pass: rr >= R.rrMin, detail: `1:${rr}` },
    { id: 'session', label: R.session === 'overlap' ? 'London + New York overlap (CAT 15:00-19:00)' : 'London or New York session (CAT 10:00-23:00, not Friday after 21:00)', pass: sessionOk, detail: session.name },
    { id: 'size', label: `Minimum lot (0.01) fits your ${riskPct}% risk`, pass: sizing.minLotFits, detail: sizing.note },
  ];
  const passed = checks.filter((c) => c.pass).length;
  const verdict = checks.every((c) => c.pass) ? 'VALID SETUP: all rules pass' : passed >= 5 ? 'ALMOST: watch closely, do not enter yet' : 'NO TRADE: wait (patience is part of the strategy)';

  return {
    price, atr, ema50, bias, dir,
    trends: { daily: dTrend, h4: h4Trend },
    structure: { bias: structure.bias, bos: structure.bos, lastHigh: structure.lastHigh, lastLow: structure.lastLow },
    levels: sr.levels, entryLevels: srEntry.levels, pivots: piv, fib, confluences, pattern, session,
    plan: { direction: dir === 'up' ? 'BUY' : 'SELL', entry: A.round(price), stop, target, stopDist, rr, ...sizing },
    checks, passed, total: checks.length, verdict,
  };
}

// Position sizing for XAU/USD.
// Standard account: 1 lot = 100 oz, so a $1 move in gold = $100 per 1.00 lot = $1 per 0.01 lot.
// Exness Cent account (XAUUSDc): 1 cent lot = 1 oz, so a $1 move = $1 per 1.00 lot = 1 US cent per 0.01 lot.
//   (Check "Contract size" in MT5: right-click the symbol > Specification.)
// lots = (balance x risk%) / (stop distance in $ x contract size)
const CONTRACT = { standard: 100, cent: 1 };
function positionSize({ balance, riskPct, stopDistance, account = 'standard', contractSize }) {
  const cs = contractSize || CONTRACT[account] || 100;
  const cent = account === 'cent';
  const riskAmount = balance * (riskPct / 100);
  const lotsExact = riskAmount / (stopDistance * cs);
  const lots = Math.floor(lotsExact * 100 + 1e-9) / 100;
  const minLotRisk = stopDistance * cs * 0.01;
  const minLotRiskPct = (minLotRisk / balance) * 100;
  const minLotFits = lots >= 0.01;
  const usc = (x) => `${Math.round(x * 100)} USC`;
  const money = (x) => (cent ? `$${A.round(x)} (${usc(x)})` : `$${A.round(x)}`);
  return {
    balance, riskPct, account, contractSize: cs, riskAmount: A.round(riskAmount), riskCents: Math.round(riskAmount * 100),
    lotsExact: A.round(lotsExact, 4), lots: Math.max(lots, 0),
    minLotRisk: A.round(minLotRisk), minLotRiskPct: A.round(minLotRiskPct, 1), minLotFits,
    unit: cent ? 'cent lots (XAUUSDc)' : 'lots',
    note: minLotFits
      ? `${lots.toFixed(2)} ${cent ? 'cent lots' : 'lots'} risks about ${money(lots * stopDistance * cs)}`
      : `Even 0.01 ${cent ? 'cent lot' : 'lot'} risks ${money(minLotRisk)} (${A.round(minLotRiskPct, 1)}% of $${balance}). ${cent ? 'Wait for a setup with a tighter stop, or trade demo.' : 'Use a cent account, a tighter setup, or keep practising on demo.'}`,
  };
}

module.exports = { CONTRACT, DEFAULT_RULES, evaluate, positionSize, sessionInfo, candlePattern };
