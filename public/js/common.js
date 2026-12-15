// Shared client code: Socket.IO live ticker, Zambia clock, AJAX helper, toast.
window.Coach = (function () {
  const socket = io();
  const listeners = [];
  let firstPx = null;

  async function api(url, opts = {}) {
    const res = await fetch(url, {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    if (res.status === 401) { location.href = '/login?next=' + encodeURIComponent(location.pathname); throw new Error('Please log in'); }
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || res.statusText);
    return json;
  }
  function toast(msg, ms = 3500) {
    const t = document.getElementById('toast');
    t.innerHTML = msg; t.style.display = 'block';
    clearTimeout(t._h); t._h = setTimeout(() => (t.style.display = 'none'), ms);
  }
  const fmt = (n, d = 2) => (n === null || n === undefined || Number.isNaN(+n) ? '—' : (+n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const catTime = (unix, withDate = true) => {
    const d = new Date(unix * 1000);
    return d.toLocaleString('en-GB', { timeZone: 'Africa/Lusaka', hour: '2-digit', minute: '2-digit', ...(withDate ? { day: '2-digit', month: 'short' } : {}) });
  };

  socket.on('tick', (t) => {
    if (firstPx === null) firstPx = t.price;
    const px = document.getElementById('livePx');
    const prev = parseFloat(px.dataset.v || t.price);
    px.textContent = fmt(t.price);
    px.dataset.v = t.price;
    px.style.color = t.price > prev ? 'var(--up)' : t.price < prev ? 'var(--down)' : '';
    const chg = document.getElementById('liveChg');
    const d = t.price - firstPx;
    chg.textContent = `${d >= 0 ? '+' : ''}${fmt(d)} since open`;
    chg.className = 'chg ' + (d >= 0 ? 'up' : 'down');
    document.getElementById('liveDot').classList.add('on');
    if (t.demo) showDemo('Demo practice data: no live provider was reachable, so prices are simulated. Add a free TWELVE_DATA_API_KEY in .env for real XAU/USD prices.');
    listeners.forEach((fn) => fn(t));
  });
  // ---------- live alerts (any page) ----------
  let audio = null;
  function beep(kind) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const notes = kind === 'exit' ? [880, 660, 440] : kind === 'signal' ? [523, 659, 784] : [660, 880];
      notes.forEach((f, i) => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.frequency.value = f; o.connect(g); g.connect(audio.destination);
        const t0 = audio.currentTime + i * 0.18;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
        o.start(t0); o.stop(t0 + 0.17);
      });
    } catch (e) { /* audio blocked until the user clicks once */ }
  }
  function speakAlert(text) {
    if (localStorage.getItem('voiceAlerts') === 'off' || !window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(text);
    const name = localStorage.getItem('voiceName');
    const v = speechSynthesis.getVoices().find((x) => x.name === name) || speechSynthesis.getVoices().find((x) => /^en/i.test(x.lang));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  }
  function popup(title, body) {
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification(title, { body, tag: title, requireInteraction: true }); } catch (e) { /* ignore */ }
    }
  }
  function alertUser(kind, title, text, say) {
    beep(kind);
    toast(`<b>${title}</b><br>${text}<br><a href="/signals">Open signals →</a>`, 20000);
    popup(title, text);
    speakAlert(say || `${title}. ${text}`);
  }
  socket.on('signal', (s) => {
    if (s.blocked) return alertUser('info', `${s.direction} signal (blocked)`, s.blocked);
    alertUser('signal', `${s.direction} signal on gold`, `Entry about ${fmt(s.entry)}, stop ${fmt(s.stop)}, target ${fmt(s.target)}.`,
      `${s.direction === 'BUY' ? 'Buy' : 'Sell'} signal on gold. Entry about ${Math.round(s.entry)}. Stop loss ${Math.round(s.stop)}. Take profit ${Math.round(s.target)}.`);
  });
  socket.on('manage', (m) => alertUser(m.level === 'exit' ? 'exit' : 'info', m.title, m.text));
  // Daily market briefing (weekdays before London, optional New York update).
  socket.on('briefing', (b) => {
    beep('info');
    toast(`<b>📋 ${b.kind === 'newyork' ? 'New York update' : 'Morning briefing'}</b><br>${b.headline}<br><a href="/briefings">Read the full briefing →</a>`, 30000);
    popup(b.kind === 'newyork' ? 'Gold: New York update' : 'Gold: morning briefing', b.headline);
    if (localStorage.getItem('briefingVoice') !== 'off') speakAlert(b.voice);
  });

  // Sidebar badge when a signal needs attention.
  socket.on('signals:state', (st) => {
    const el = document.getElementById('navSig'); if (!el || !st) return;
    const s = String(st.status || '').toUpperCase();
    const map = { BUY_NOW: 'BUY', SELL_NOW: 'SELL', GET_READY: 'READY', IN_TRADE: 'OPEN' };
    el.hidden = !map[s]; el.textContent = map[s] || ''; el.className = 'nav-badge ' + s.toLowerCase();
  });
  socket.on('disconnect', () => document.getElementById('liveDot').classList.remove('on'));

  function showDemo(msg) {
    const b = document.getElementById('demoBanner');
    if (b && b.style.display !== 'block') { b.textContent = msg; b.style.display = 'block'; }
    const d = document.getElementById('demoBadge'); if (d) d.hidden = false;
  }
  function clock() {
    const el = document.getElementById('catClock');
    if (el) el.textContent = new Date().toLocaleTimeString('en-GB', { timeZone: 'Africa/Lusaka', hour: '2-digit', minute: '2-digit' }) + ' CAT';
  }
  document.addEventListener('DOMContentLoaded', () => { clock(); setInterval(clock, 15000); });

  return { api, toast, fmt, catTime, onTick: (fn) => listeners.push(fn), showDemo, socket, beep, speakAlert };
})();
