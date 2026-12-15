// Interactive parts of the NCI lessons: base-timeframe psychology quiz (lesson 33), SOP checklist + PDCA notes (lesson 35).
      (function () {
        const go = document.getElementById('tfqGo'); if (!go) return;
        const saved = localStorage.getItem('nciTfQuiz');
        const show = (r) => {
          const n = { A: 0, B: 0, C: 0 }; r.split('').forEach((x) => n[x]++);
          const most = n.C >= 2 ? 'C' : n.B >= 2 ? 'B' : n.A >= 2 ? 'A' : r.includes('C') ? 'C' : 'B';
          const txt = { A: '<b>Mostly A: you can trade any timeframe you want.</b> M15 is still the coach’s recommendation for balance.', B: '<b>Mostly B: start on M15 or higher.</b> This website’s default NCI strategy is M15 with H1 condition.', C: '<b>Mostly C: start on H4 and higher.</b> In the Strategy Lab, “NCI on H1 (H4 condition)” is the closest; trade fewer setups and keep risk at 1%.' }[most];
          document.getElementById('tfqOut').innerHTML = `<div class="simple-box">Your answers: ${r.split('').map((x, i) => (i + 1) + '-' + x).join(' ')}. ${txt}</div>`;
        };
        if (saved) { saved.split('').forEach((x, i) => { const el = document.querySelector(`input[name=q${i + 1}][value=${x}]`); if (el) el.checked = true; }); show(saved); }
        go.addEventListener('click', () => {
          const r = [1, 2, 3].map((i) => (document.querySelector(`input[name=q${i}]:checked`) || {}).value).join('');
          if (r.length < 3) return Coach.toast('Answer all three questions first.');
          localStorage.setItem('nciTfQuiz', r); show(r);
        });
      })();
      (function () {
        const box = document.getElementById('sop'); if (!box) return;
        const cbs = [...box.querySelectorAll('input[type=checkbox]')];
        const upd = () => { const n = cbs.filter((c) => c.checked).length; const o = document.getElementById('sopOut'); o.textContent = n === cbs.length ? '9 / 9: valid NCI trade plan. Journal it before you click buy/sell.' : n + ' / 9: no trade yet'; o.className = 'verdict ' + (n === cbs.length ? 'ok' : n >= 7 ? 'almost' : 'no'); };
        cbs.forEach((c) => c.addEventListener('change', upd));
        document.getElementById('sopReset').addEventListener('click', () => { cbs.forEach((c) => (c.checked = false)); upd(); });
        const saved = JSON.parse(localStorage.getItem('nciPdca') || '{}');
        document.querySelectorAll('[data-p]').forEach((t) => { t.value = saved[t.dataset.p] || ''; t.addEventListener('input', () => { saved[t.dataset.p] = t.value; localStorage.setItem('nciPdca', JSON.stringify(saved)); }); });
      })();
