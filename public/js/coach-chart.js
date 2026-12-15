// Candlestick chart with auto-drawn coach overlays (TradingView lightweight-charts v5).
// Times are shifted +2h so the axis reads in Zambia time (CAT).
window.CoachChart = function (container, options = {}) {
  const LC = window.LightweightCharts;
  const CAT = 7200;
  const SECS = { '15min': 900, '1h': 3600, '4h': 14400, '1day': 86400 };
  const overlays = new Set(options.overlays || ['sr', 'structure', 'ema']);
  const COLORS = { up: '#26a69a', down: '#ef5350', gold: '#e2b54a', blue: '#5b9cff', pivot: '#b48cff', muted: '#6b7383' };

  const chart = LC.createChart(container, {
    autoSize: true,
    layout: { background: { color: '#12151b' }, textColor: '#aab2c0', fontSize: 12 },
    grid: { vertLines: { color: '#1c2029' }, horzLines: { color: '#1c2029' } },
    rightPriceScale: { borderColor: '#2a2f3a' },
    timeScale: { borderColor: '#2a2f3a', timeVisible: true, secondsVisible: false, rightOffset: 6 },
    crosshair: { mode: 0 },
  });
  const candles = chart.addSeries(LC.CandlestickSeries, {
    upColor: COLORS.up, downColor: COLORS.down, wickUpColor: COLORS.up, wickDownColor: COLORS.down, borderVisible: false,
  });
  const ema50 = chart.addSeries(LC.LineSeries, { color: COLORS.gold, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
  const ema200 = chart.addSeries(LC.LineSeries, { color: COLORS.blue, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
  const markers = LC.createSeriesMarkers(candles, []);
  // BraveFx trend lines / channels: a few 2-point line series.
  const tlSeries = [0, 1, 2, 3].map(() => chart.addSeries(LC.LineSeries, { color: '#26a69a', lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }));
  let lines = [];
  let state = { interval: options.interval || '1h', data: null, last: null };

  const line = (price, color, title, style = 2, width = 1) =>
    lines.push(candles.createPriceLine({ price, color, title, lineStyle: style, lineWidth: width, axisLabelVisible: true }));

  function draw() {
    const d = state.data;
    if (!d) return;
    lines.forEach((l) => candles.removePriceLine(l));
    lines = [];
    const o = d.overlays;
    ema50.setData(overlays.has('ema') ? o.ema50.map((p) => ({ time: p.time + CAT, value: p.value })) : []);
    ema200.setData(overlays.has('ema') ? o.ema200.map((p) => ({ time: p.time + CAT, value: p.value })) : []);

    const mk = overlays.has('structure') ? o.structure.map((p) => ({
      time: p.time + CAT,
      position: p.type === 'high' ? 'aboveBar' : 'belowBar',
      shape: p.type === 'high' ? 'arrowDown' : 'arrowUp',
      color: p.label === 'HH' || p.label === 'HL' ? COLORS.up : p.label === 'LH' || p.label === 'LL' ? COLORS.down : COLORS.muted,
      text: p.label,
    })) : [];
    // NCI (your coach's course): candle types in the course colours, valid patterns, key level, recent high/low.
    if (overlays.has('nci') && o.nci) {
      const N = o.nci;
      const since = d.candles.length > 160 ? d.candles[d.candles.length - 160].time : 0;
      const TYPE = { maru: ['M', '#26a69a'], smaru: ['SM', '#00e5a0'], pinbar: ['P', '#5b9cff'], doji: ['D', '#ef5350'] };
      N.candles.filter((c) => c.time >= since).forEach((c) => {
        const [t, col] = TYPE[c.type];
        mk.push({ time: c.time + CAT, position: c.dir === 'down' ? 'aboveBar' : 'belowBar', shape: 'circle', color: col, text: t, size: 0.5 });
      });
      N.patterns.filter((p) => p.time >= since).forEach((p) => mk.push({ time: p.time + CAT, position: p.dir === 'up' ? 'belowBar' : 'aboveBar', shape: p.dir === 'up' ? 'arrowUp' : 'arrowDown', color: COLORS.gold, text: p.code }));
      N.events.filter((e) => e.time >= since && e.ev.some((x) => /trend change|valid breakout|fake breakout/.test(x))).forEach((e) => {
        const tc = e.ev.find((x) => /trend change/.test(x));
        if (!tc && e.ev.some((x) => /fake breakout/.test(x)) && !e.ev.some((x) => /valid breakout/.test(x))) { mk.push({ time: e.time + CAT, position: 'aboveBar', shape: 'square', color: '#ef5350', text: 'FBO' }); return; }
        mk.push({ time: e.time + CAT, position: 'aboveBar', shape: 'square', color: tc ? '#ff9f7a' : '#b48cff', text: tc ? (tc.endsWith('up') ? 'TREND ↑' : 'TREND ↓') : 'VB' });
      });
      const s = N.state;
      if (s) {
        line(s.kl, '#ff9f7a', `KL (${s.trend === 'up' ? 'up' : 'down'})`, 0, 2);
        line(s.recent, '#b48cff', s.trend === 'up' ? 'Recent high' : 'Recent low', 2, 1);
        if (s.brt) line(s.brt, '#7dd3fc', 'BRT', 3, 1);
        if (s.poi) { line(s.poi.high, '#fbbf24', 'POI', 1, 1); line(s.poi.low, '#fbbf24', 'POI', 1, 1); }
        if (s.imb) { line(s.imb.high, '#f472b6', 'IMB', 3, 1); line(s.imb.low, '#f472b6', 'IMB', 3, 1); }
        if (s.range) { line(s.range.high, '#aab2c0', 'Range', 1, 1); line(s.range.low, '#aab2c0', 'Range', 1, 1); }
      }
    }
    // BraveFx (trend lines, channels, 3-touch S/R zones, chart patterns, candlestick reversal patterns).
    const B = overlays.has('bfx') && o.bfx ? o.bfx : null;
    const keepRange = chart.timeScale().getVisibleLogicalRange();
    tlSeries.forEach((sr, k) => {
      const l = B && B.lines[k];
      if (!l || l.t2 <= l.t1) { sr.setData([]); return; }
      sr.applyOptions({ color: l.kind === 'trend' ? (l.d === 'up' ? COLORS.up : COLORS.down) : '#b48cff', lineStyle: l.kind === 'trend' ? 0 : 2, title: l.kind === 'trend' ? `Trend line ${l.touches}x` : 'Channel' });
      sr.setData([{ time: l.t1 + CAT, value: +l.p1.toFixed(2) }, { time: l.t2 + CAT, value: +l.p2.toFixed(2) }]);
    });
    if (keepRange) chart.timeScale().setVisibleLogicalRange(keepRange);
    if (B) {
      const since = d.candles.length > 160 ? d.candles[d.candles.length - 160].time : 0;
      B.levels.forEach((l) => line(l.price, l.kind === 'support' ? COLORS.up : COLORS.down, `${l.kind === 'support' ? 'S' : 'R'} zone ${l.touches}x`, 0, 2));
      B.candles.filter((c) => c.time >= since).slice(-8).forEach((c) => mk.push({ time: c.time + CAT, position: c.d === 'up' ? 'belowBar' : 'aboveBar', shape: 'circle', color: COLORS.gold, text: c.code || c.name, size: 0.5 }));
      B.patterns.filter((p) => p.time >= since).forEach((p) => mk.push({ time: p.time + CAT, position: p.d === 'up' ? 'belowBar' : 'aboveBar', shape: p.d === 'up' ? 'arrowUp' : 'arrowDown', color: '#7dd3fc', text: p.code || p.name }));
    }
    mk.sort((a, b) => a.time - b.time);
    markers.setMarkers(mk);

    if (overlays.has('sr')) o.sr.forEach((l) => line(l.price, l.kind === 'support' ? COLORS.up : COLORS.down, `${l.kind === 'support' ? 'S' : 'R'} ${l.touches}x`, 2, Math.min(3, l.touches)));
    if (overlays.has('pivots') && d.coach.pivots) ['R2', 'R1', 'P', 'S1', 'S2'].forEach((k) => line(d.coach.pivots[k], COLORS.pivot, k, 1));
    if (overlays.has('fib') && o.fib) o.fib.levels.forEach((l) => {
      const key = [0.382, 0.5, 0.618].includes(l.ratio);
      line(l.price, key ? COLORS.gold : COLORS.muted, `Fib ${(l.ratio * 100).toFixed(1)}%`, key ? 0 : 3, key ? 1 : 1);
    });
    if (overlays.has('atr') && o.atr) {
      const px = d.candles.at(-1).close;
      line(px + 1.5 * o.atr, '#f0a33a', '+1.5 ATR', 3);
      line(px - 1.5 * o.atr, '#f0a33a', '−1.5 ATR', 3);
    }
    if (overlays.has('plan')) {
      const p = d.coach.plan;
      line(p.entry, '#ffffff', `${p.direction} entry`, 0, 1);
      line(p.stop, COLORS.down, 'Stop', 0, 2);
      line(p.target, COLORS.up, `Target 1:${p.rr}`, 0, 2);
    }
  }

  async function load(interval = state.interval, query = {}) {
    state.interval = interval;
    const qs = new URLSearchParams({ interval, ...query }).toString();
    const d = await Coach.api(`/api/analysis?${qs}`);
    state.data = d;
    candles.setData(d.candles.map((c) => ({ ...c, time: c.time + CAT })));
    state.last = { ...d.candles.at(-1) };
    draw();
    const visible = { '15min': 7 * 96, '1h': 24 * 7, '4h': 6 * 30, '1day': 180 }[interval];
    if (state.rangedFor !== interval) {
      chart.timeScale().setVisibleLogicalRange({ from: d.candles.length - visible, to: d.candles.length + 5 });
      state.rangedFor = interval;
    }
    if (d.demo) Coach.showDemo(`Demo practice data: ${d.warning || 'DATA_PROVIDER=demo'}. Add a free TWELVE_DATA_API_KEY in .env for real XAU/USD prices.`);
    options.onData && options.onData(d);
    return d;
  }

  // Live tick: update the forming candle, or open a new one when the bucket rolls over.
  Coach.onTick((t) => {
    if (!state.last) return;
    const secs = SECS[state.interval];
    const bucket = Math.floor(t.time / secs) * secs;
    if (bucket > state.last.time) state.last = { time: bucket, open: state.last.close, high: t.price, low: t.price, close: t.price };
    else if (bucket < state.last.time) return;
    state.last.high = Math.max(state.last.high, t.price);
    state.last.low = Math.min(state.last.low, t.price);
    state.last.close = t.price;
    candles.update({ ...state.last, time: state.last.time + CAT });
  });

  return {
    load,
    chart,
    series: candles,
    get interval() { return state.interval; },
    get candles() { return state.data ? state.data.candles : []; },
    get lastBar() { return state.last; },
    setOverlay(name, on) { on ? overlays.add(name) : overlays.delete(name); draw(); },
    setOverlays(list) { overlays.clear(); list.forEach((o) => overlays.add(o)); draw(); },
    // Show a time window (used by history examples).
    focusTimes(from, to) {
      const c = state.data.candles;
      let a = c.findIndex((x) => x.time >= from); if (a < 0) a = 0;
      let b = c.findIndex((x) => x.time >= to); if (b < 0) b = c.length - 1;
      chart.timeScale().setVisibleLogicalRange({ from: a - 2, to: b + 2 });
      state.rangedFor = state.interval;
    },
    // Show the last `bars` candles (plus a little space on the right).
    focus(bars, right = 6) { const n = state.data.candles.length; chart.timeScale().setVisibleLogicalRange({ from: n - bars, to: n + right }); },
    get data() { return state.data; },
  };
};
