// TradingView-style drawing tools on top of a CoachChart.
// Tools: trend line, horizontal line, zone (rectangle), Fibonacci retracement, text note.
// Select a drawing to drag it or its handles, Delete to remove, Ctrl+Z to undo. Saved to the server (MongoDB).
window.ChartDrawings = function (cc, container, toolbar) {
  // toolbar = null gives a read-only layer, used by the voice teacher on lesson pages.
  const CAT = 7200;
  const SECS = { '15min': 900, '1h': 3600, '4h': 14400, '1day': 86400 };
  const FIBS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  const TWO_POINT = ['trend', 'rect', 'fib'];
  const chart = cc.chart;
  const series = cc.series;
  const ts = chart.timeScale();

  container.style.position = 'relative';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:3';
  container.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  let items = [];
  let tool = 'cursor';
  let pending = null; // first point of a two-point tool
  let hover = null; // current mouse point (data coords)
  let selected = null;
  let drag = null;
  let visible = true;
  let magnet = true;
  let color = '#e2b54a';
  const undo = [];

  // ---------- time <-> logical index (works for any timeframe and into the future) ----------
  function times() {
    const t = cc.candles.map((c) => c.time);
    const lb = cc.lastBar;
    if (lb && (!t.length || lb.time > t[t.length - 1])) t.push(lb.time);
    return t;
  }
  function timeToLogical(time) {
    const t = times(), secs = SECS[cc.interval], n = t.length - 1;
    if (n < 0) return null;
    if (time <= t[0]) return (time - t[0]) / secs;
    if (time >= t[n]) return n + (time - t[n]) / secs;
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[m] <= time) lo = m; else hi = m; }
    return lo + (time - t[lo]) / (t[hi] - t[lo]);
  }
  function logicalToTime(l) {
    const t = times(), secs = SECS[cc.interval], n = t.length - 1;
    if (l <= 0) return Math.round(t[0] + l * secs);
    if (l >= n) return Math.round(t[n] + (l - n) * secs);
    const i = Math.floor(l);
    return Math.round(t[i] + (l - i) * (t[i + 1] - t[i]));
  }
  function toXY(p) {
    const l = timeToLogical(p.time);
    // logicalToCoordinate only handles whole bars, so interpolate between neighbours for in-between times.
    let x = null;
    if (l !== null) {
      const i = Math.floor(l), f = l - i;
      const x0 = ts.logicalToCoordinate(i);
      const x1 = f ? ts.logicalToCoordinate(i + 1) : x0;
      x = x0 === null || x1 === null ? null : x0 + (x1 - x0) * f;
    }
    const y = series.priceToCoordinate(p.price);
    return x === null || y === null ? null : { x, y };
  }
  function fromXY(x, y, snap = magnet) {
    let l = ts.coordinateToLogical(x);
    let price = series.coordinateToPrice(y);
    if (l === null || price === null) return null;
    const bars = cc.candles;
    if (snap) {
      const i = Math.round(l);
      const bar = i === bars.length - 1 || i === bars.length ? cc.lastBar : bars[i];
      if (bar && i >= 0) {
        const cand = [bar.open, bar.high, bar.low, bar.close].map((p) => ({ p, d: Math.abs(series.priceToCoordinate(p) - y) }));
        const best = cand.sort((a, b) => a.d - b.d)[0];
        if (best.d < 25) { price = best.p; l = i; }
      }
    }
    return { time: logicalToTime(l), price: Math.round(price * 100) / 100 };
  }
  const local = (e) => { const r = container.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  // ---------- rendering ----------
  const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  function label(text, x, y, col, align = 'left') {
    ctx.font = '11px system-ui, sans-serif';
    const w = ctx.measureText(text).width + 8;
    const bx = align === 'right' ? x - w : x;
    ctx.fillStyle = 'rgba(18,21,27,.85)'; ctx.fillRect(bx, y - 8, w, 16);
    ctx.fillStyle = col; ctx.fillText(text, bx + 4, y + 4);
  }
  function handle(p) { ctx.fillStyle = '#12151b'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }

  function drawItem(it, isSel, W) {
    const pts = it.points.map(toXY);
    if (pts.some((p) => !p)) return;
    const [a, b] = pts;
    ctx.strokeStyle = it.color; ctx.lineWidth = isSel ? 2.5 : 1.6; ctx.setLineDash([]);
    if (it.type === 'trend') {
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      const change = it.points[1].price - it.points[0].price;
      if (isSel) label(`${change >= 0 ? '+' : ''}${change.toFixed(2)} $`, b.x + 8, b.y, it.color);
    } else if (it.type === 'hline') {
      ctx.beginPath(); ctx.moveTo(0, a.y); ctx.lineTo(W, a.y); ctx.stroke();
      label(it.points[0].price.toFixed(2) + (it.text ? ' · ' + it.text : ''), W - 4, a.y, it.color, 'right');
    } else if (it.type === 'rect') {
      const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(a.x - b.x), h = Math.abs(a.y - b.y);
      ctx.fillStyle = hexA(it.color, 0.14); ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
      const hi = Math.max(it.points[0].price, it.points[1].price), lo = Math.min(it.points[0].price, it.points[1].price);
      label(`${lo.toFixed(2)} – ${hi.toFixed(2)}${it.text ? ' · ' + it.text : ''}`, x + 2, y - 10, it.color);
    } else if (it.type === 'fib') {
      const p0 = it.points[0].price, p1 = it.points[1].price;
      const x0 = Math.min(a.x, b.x);
      const yOf = (r) => series.priceToCoordinate(p1 - (p1 - p0) * r);
      const y382 = yOf(0.382), y618 = yOf(0.618);
      ctx.fillStyle = hexA(it.color, 0.12); ctx.fillRect(x0, Math.min(y382, y618), W - x0, Math.abs(y618 - y382));
      FIBS.forEach((r) => {
        const y = yOf(r); if (y === null) return;
        ctx.globalAlpha = [0.382, 0.5, 0.618].includes(r) ? 1 : 0.55;
        ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(W, y); ctx.stroke();
        ctx.globalAlpha = 1;
        label(`${(r * 100).toFixed(1)}%  ${(p1 - (p1 - p0) * r).toFixed(2)}`, x0 + 2, y - 9, it.color);
      });
      ctx.setLineDash([4, 4]); ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.globalAlpha = 1; ctx.setLineDash([]);
    } else if (it.type === 'text') {
      ctx.font = '600 13px system-ui, sans-serif';
      const w = ctx.measureText(it.text).width + 12;
      ctx.fillStyle = hexA(it.color, 0.2); ctx.strokeStyle = it.color;
      ctx.fillRect(a.x, a.y - 11, w, 22); ctx.strokeRect(a.x, a.y - 11, w, 22);
      ctx.fillStyle = '#fff'; ctx.fillText(it.text, a.x + 6, a.y + 5);
      it._w = w;
    }
    if (isSel) pts.forEach(handle);
  }

  function frame() {
    const dpr = window.devicePixelRatio || 1;
    const W = ts.width(), H = chart.paneSize().height;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (visible && cc.candles.length) {
      items.forEach((it) => drawItem(it, selected && it._id === selected._id, W));
      if (pending && hover) drawItem({ type: tool, points: [pending, hover], color }, true, W);
      else if (tool !== 'cursor' && hover) { const p = toXY(hover); if (p) handle(p); }
    }
    if (cc.candles.length && demo.length) drawDemo(W);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---------- hit testing ----------
  function distSeg(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }
  function hit(m) {
    for (let k = items.length - 1; k >= 0; k--) {
      const it = items[k];
      const pts = it.points.map(toXY);
      if (pts.some((p) => !p)) continue;
      const h = pts.findIndex((p) => Math.hypot(p.x - m.x, p.y - m.y) < 8);
      if (h >= 0) return { it, handle: h };
      const [a, b] = pts;
      let on = false;
      if (it.type === 'trend') on = distSeg(m, a, b) < 6;
      else if (it.type === 'hline') on = Math.abs(m.y - a.y) < 6;
      else if (it.type === 'rect') on = m.x >= Math.min(a.x, b.x) - 4 && m.x <= Math.max(a.x, b.x) + 4 && m.y >= Math.min(a.y, b.y) - 4 && m.y <= Math.max(a.y, b.y) + 4;
      else if (it.type === 'fib') {
        const p0 = it.points[0].price, p1 = it.points[1].price;
        on = m.x >= Math.min(a.x, b.x) - 4 && FIBS.some((r) => Math.abs(series.priceToCoordinate(p1 - (p1 - p0) * r) - m.y) < 5);
      } else if (it.type === 'text') on = m.x >= a.x && m.x <= a.x + (it._w || 60) && Math.abs(m.y - a.y) < 12;
      if (on) return { it, handle: -1 };
    }
    return null;
  }

  // ---------- server sync ----------
  const strip = (it) => ({ type: it.type, points: it.points, color: it.color, text: it.text || '', interval: it.interval });
  async function create(it, record = true) {
    const saved = await Coach.api('/api/drawings', { method: 'POST', body: strip(it) });
    items.push(saved);
    if (record) undo.push({ op: 'add', id: saved._id });
    return saved;
  }
  async function remove(it, record = true) {
    items = items.filter((x) => x._id !== it._id);
    if (selected && selected._id === it._id) selected = null;
    await Coach.api('/api/drawings/' + it._id, { method: 'DELETE' });
    if (record) undo.push({ op: 'delete', item: strip(it), id: it._id });
  }
  async function persist(it) { await Coach.api('/api/drawings/' + it._id, { method: 'PUT', body: strip(it) }); }
  const swapId = (oldId, newId) => undo.forEach((u) => { if (u.id === oldId) u.id = newId; });

  async function doUndo() {
    const u = undo.pop();
    if (!u) return Coach.toast('Nothing to undo');
    const it = items.find((x) => x._id === u.id);
    if (u.op === 'add' && it) await remove(it, false);
    if (u.op === 'delete') { const s = await create(u.item, false); swapId(u.id, s._id); }
    if (u.op === 'update' && it) { it.points = u.before.points; it.text = u.before.text; await persist(it); }
    if (toolbar) refreshButtons();
  }

  // ---------- teaching layer: temporary shapes the voice teacher draws ----------
  let demo = [];
  function drawPointer(it, now) {
    const p = toXY(it.points[0]);
    if (!p) return;
    const r = 11 + 4 * Math.sin(now / 180);
    ctx.strokeStyle = it.color || '#ffffff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = hexA(it.color || '#ffffff', 0.25); ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fill();
    if (it.text) { ctx.font = '600 12px system-ui, sans-serif'; label(it.text, p.x - ctx.measureText(it.text).width / 2 - 4, p.y - r - 14, it.color || '#ffffff'); }
  }
  function drawDemo(W) {
    const now = performance.now();
    demo.forEach((it) => {
      const prog = Math.min(1, (now - it.born) / 800);
      ctx.globalAlpha = 0.25 + 0.75 * prog;
      if (it.type === 'pointer') drawPointer(it, now);
      else if (it.type === 'trend' && prog < 1) {
        const [a, b] = it.points;
        drawItem({ ...it, points: [a, { time: a.time + (b.time - a.time) * prog, price: a.price + (b.price - a.price) * prog }] }, false, W);
      } else drawItem(it, false, W);
      ctx.globalAlpha = 1;
    });
  }
  const teach = {
    add(it) { demo.push({ color: '#ffffff', text: '', ...it, born: performance.now() }); },
    clear() { demo = []; },
  };

  if (toolbar) {
  // ---------- interaction ----------
  let consumed = false;
  function setTool(t) {
    tool = t; pending = null;
    if (t !== 'cursor') selected = null;
    chart.applyOptions({ handleScroll: t === 'cursor', handleScale: t === 'cursor' });
    container.style.cursor = t === 'cursor' ? '' : 'crosshair';
    toolbar.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
    refreshButtons();
  }
  function refreshButtons() {
    const del = toolbar.querySelector('[data-act="delete"]');
    if (del) del.disabled = !selected;
  }

  function askText(pos, done) {
    const inp = document.createElement('input');
    inp.placeholder = 'Type a note, press Enter';
    inp.style.cssText = `position:absolute;left:${pos.x}px;top:${pos.y - 14}px;z-index:5;width:220px;border-color:${color}`;
    container.appendChild(inp);
    setTimeout(() => inp.focus(), 0);
    let finished = false;
    const finish = (ok) => { if (finished) return; finished = true; const v = inp.value.trim(); inp.remove(); if (ok && v) done(v); };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
    inp.addEventListener('blur', () => finish(true));
    ['pointerdown', 'mousedown'].forEach((ev) => inp.addEventListener(ev, (e) => e.stopPropagation()));
  }

  container.addEventListener('pointerdown', async (e) => {
    consumed = false;
    if (e.button !== 0 || e.target.tagName === 'INPUT') return;
    const m = local(e);
    if (m.x > ts.width()) return; // clicks on the price scale stay with the chart
    if (tool !== 'cursor') {
      consumed = true; e.preventDefault(); e.stopPropagation();
      const pt = fromXY(m.x, m.y);
      if (!pt) return;
      const base = { color, interval: cc.interval, text: '' };
      if (tool === 'hline') { await create({ ...base, type: 'hline', points: [pt] }); setTool('cursor'); }
      else if (tool === 'text') {
        const t0 = tool; setTool('cursor');
        askText(m, (txt) => create({ ...base, type: t0, points: [fromXY(m.x, m.y, false)], text: txt }));
      } else if (!pending) pending = pt;
      else {
        const it = await create({ ...base, type: tool, points: [pending, pt] });
        selected = it; setTool('cursor');
      }
      return;
    }
    const h = hit(m);
    selected = h ? h.it : null;
    refreshButtons();
    if (h) {
      consumed = true; e.preventDefault(); e.stopPropagation();
      chart.applyOptions({ handleScroll: false, handleScale: false });
      drag = { it: h.it, handle: h.handle, start: fromXY(m.x, m.y, false), startL: ts.coordinateToLogical(m.x), orig: JSON.parse(JSON.stringify(h.it.points)), before: { points: JSON.parse(JSON.stringify(h.it.points)), text: h.it.text }, moved: false };
    }
  }, true);
  ['mousedown', 'touchstart'].forEach((ev) => container.addEventListener(ev, (e) => { if (consumed) e.stopPropagation(); }, true));

  container.addEventListener('pointermove', (e) => {
    const m = local(e);
    if (drag) {
      const cur = fromXY(m.x, m.y, drag.handle >= 0 && magnet);
      if (!cur) return;
      drag.moved = true;
      if (drag.handle >= 0) drag.it.points[drag.handle] = cur;
      else {
        const dl = ts.coordinateToLogical(m.x) - drag.startL;
        const dp = cur.price - drag.start.price;
        drag.it.points = drag.orig.map((p) => ({ time: logicalToTime(timeToLogical(p.time) + dl), price: Math.round((p.price + dp) * 100) / 100 }));
      }
      return;
    }
    hover = tool !== 'cursor' ? fromXY(m.x, m.y) : null;
    if (tool === 'cursor') container.style.cursor = hit(m) ? 'pointer' : '';
  });
  window.addEventListener('pointerup', async () => {
    if (!drag) return;
    const d = drag; drag = null;
    chart.applyOptions({ handleScroll: true, handleScale: true });
    if (d.moved) { undo.push({ op: 'update', id: d.it._id, before: d.before }); await persist(d.it); }
  });
  container.addEventListener('pointerleave', () => { hover = null; });

  document.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { e.preventDefault(); remove(selected).then(refreshButtons); }
    else if (e.key === 'Escape') setTool('cursor');
    else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const map = { v: 'cursor', t: 'trend', h: 'hline', r: 'rect', f: 'fib', n: 'text' };
      if (map[e.key.toLowerCase()]) setTool(map[e.key.toLowerCase()]);
    }
  });

  // ---------- toolbar ----------
  let clearArmed = false;
  toolbar.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tool) return setTool(b.dataset.tool);
    const act = b.dataset.act;
    if (act === 'undo') doUndo();
    if (act === 'delete' && selected) { await remove(selected); refreshButtons(); }
    if (act === 'clear') {
      if (!clearArmed) { clearArmed = true; b.textContent = 'Click again to clear all'; setTimeout(() => { clearArmed = false; b.textContent = 'Clear all'; }, 3000); return; }
      clearArmed = false; b.textContent = 'Clear all';
      items.forEach((it) => undo.push({ op: 'delete', item: strip(it), id: it._id }));
      items = []; selected = null;
      await Coach.api('/api/drawings/all', { method: 'DELETE' });
    }
  });
  toolbar.querySelector('[data-act="color"]').addEventListener('input', (e) => {
    color = e.target.value;
    if (selected) { selected.color = color; persist(selected); }
  });
  toolbar.querySelector('[data-act="magnet"]').addEventListener('change', (e) => { magnet = e.target.checked; });
  toolbar.querySelector('[data-act="show"]').addEventListener('change', (e) => { visible = e.target.checked; });

  Coach.api('/api/drawings').then((d) => { items = d; }).catch(() => {});
  setTool('cursor');
  } // end if (toolbar)
  return { setTool: toolbar ? setTool : () => {}, teach, get items() { return items; } };
};
