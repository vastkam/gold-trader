// Voice teacher: speaks each step with the browser's built-in speech (Web Speech API, free, no key)
// and runs a chart action at the start of every step. Captions always show, so it also works muted.
window.Narrator = function (root, buildSteps) {
  const synth = window.speechSynthesis || null;
  const $ = (sel) => root.querySelector(sel);
  let steps = [];
  let idx = 0;
  let playing = false;
  let token = 0;
  let voice = null;
  let rate = Number(localStorage.getItem('voiceRate') || 0.95);
  $('[data-n="rate"]').value = String(rate);

  // ----- voices -----
  function loadVoices() {
    if (!synth) { $('[data-n="voice"]').innerHTML = '<option>No voice in this browser (captions only)</option>'; return; }
    const all = synth.getVoices().filter((v) => /^en/i.test(v.lang));
    if (!all.length) { $('[data-n="voice"]').innerHTML = '<option>Default voice</option>'; return; }
    const saved = localStorage.getItem('voiceName');
    const pref = all.find((v) => v.name === saved)
      || all.find((v) => /Google UK English (Male|Female)|Natural|Neural/i.test(v.name))
      || all.find((v) => /en-GB/i.test(v.lang)) || all[0];
    voice = pref;
    $('[data-n="voice"]').innerHTML = all.map((v) => `<option ${v === pref ? 'selected' : ''}>${v.name}</option>`).join('');
  }
  if (synth) { loadVoices(); synth.onvoiceschanged = loadVoices; } else loadVoices();
  $('[data-n="voice"]').addEventListener('change', (e) => {
    voice = synth.getVoices().find((v) => v.name === e.target.value) || voice;
    localStorage.setItem('voiceName', e.target.value);
  });
  $('[data-n="rate"]').addEventListener('change', (e) => { rate = Number(e.target.value); localStorage.setItem('voiceRate', rate); });

  // ----- speaking -----
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const sentences = (t) => t.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]*/g).map((x) => x.trim()).filter(Boolean);
  function speak(text) {
    const est = (text.split(' ').length / 2.6 / rate) * 1000;
    return new Promise((resolve) => {
      if (!synth || $('[data-n="mute"]').checked) return setTimeout(resolve, est + 300);
      const u = new SpeechSynthesisUtterance(text);
      if (voice) { u.voice = voice; u.lang = voice.lang; }
      u.rate = rate;
      let done = false;
      const fin = () => { if (!done) { done = true; clearTimeout(watchdog); resolve(); } };
      const watchdog = setTimeout(fin, est * 2.5 + 4000); // some browsers never fire onend
      u.onend = fin; u.onerror = fin;
      synth.speak(u);
    });
  }
  function caption(text) { $('[data-n="caption"]').textContent = text; }
  function ui() {
    $('[data-n="play"]').textContent = playing ? '⏸ Pause' : idx > 0 && idx < steps.length ? '▶ Resume' : '▶ Teach me (voice)';
    $('[data-n="count"]').textContent = steps.length ? `Step ${Math.min(idx + 1, steps.length)} of ${steps.length}` : '';
    $('[data-n="bar"]').style.width = steps.length ? `${((idx + (playing ? 0.5 : 0)) / steps.length) * 100}%` : '0';
    root.classList.toggle('speaking', playing);
  }

  async function run(i) {
    const my = ++token;
    idx = i;
    ui();
    const st = steps[i];
    try { if (st.do) await st.do(); } catch (e) { console.warn('step action failed', e); }
    for (const s of sentences(st.say)) {
      if (my !== token) return;
      caption(s);
      await speak(s);
    }
    if (my !== token) return;
    await sleep(500);
    if (my !== token) return;
    if (i + 1 < steps.length) run(i + 1);
    else { playing = false; idx = steps.length; ui(); caption('Lesson finished. Press Teach me to hear it again, or try the quiz.'); }
  }
  function halt() { token++; if (synth) synth.cancel(); }

  async function start(from = idx) {
    if (!steps.length || from >= steps.length) { caption('Getting the live chart ready…'); steps = await buildSteps(); from = 0; }
    playing = true;
    run(from);
  }
  $('[data-n="play"]').addEventListener('click', () => {
    if (playing) { halt(); playing = false; ui(); return; }
    start();
  });
  $('[data-n="next"]').addEventListener('click', async () => {
    let to;
    if (!steps.length) { steps = await buildSteps(); to = 0; } else to = Math.min(idx + 1, steps.length - 1);
    halt();
    if (playing) run(to); else { idx = to; ui(); steps[to].do && (await steps[to].do()); caption(steps[to].say); }
  });
  $('[data-n="prev"]').addEventListener('click', async () => {
    if (!steps.length) return;
    halt(); const to = Math.max(idx - 1, 0);
    if (playing) run(to); else { idx = to; ui(); steps[to].do && (await steps[to].do()); caption(steps[to].say); }
  });
  $('[data-n="restart"]').addEventListener('click', async () => { halt(); steps = []; idx = 0; start(0); });
  window.addEventListener('beforeunload', halt);
  ui();
  return { start, stop: () => { halt(); playing = false; ui(); } };
};
