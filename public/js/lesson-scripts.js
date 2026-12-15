// Spoken walkthroughs. Each lesson returns steps: { say: 'what the teacher says', do: () => chart action }.
// Every number comes from the live analysis, so the lesson changes with the market.
window.LessonScripts = (function () {
  const n0 = (x) => Math.round(x).toLocaleString('en-US');
  const n2 = (x) => (Math.round(x * 100) / 100).toString();
  const dollars = (x) => `${n2(x)} dollars`;
  const SECS = { '15min': 900, '1h': 3600, '4h': 14400, '1day': 86400 };
  const dirWord = (d) => (d === 'up' ? 'up' : d === 'down' ? 'down' : 'sideways');
  const C = { gold: '#e2b54a', up: '#26a69a', down: '#ef5350', white: '#ffffff', blue: '#5b9cff', purple: '#b48cff' };

  // Chart helpers the scripts use.
  function teacher(cc, layer) {
    const sync = (list) => document.querySelectorAll('[data-ov]').forEach((cb) => (cb.checked = list.includes(cb.dataset.ov)));
    return {
      get d() { return cc.data; },
      overlays(list) { cc.setOverlays(list); sync(list); },
      focus(bars) { cc.focus(bars); },
      clear() { layer.teach.clear(); },
      add(it) { layer.teach.add(it); },
      point(time, price, text, color = C.white) { layer.teach.add({ type: 'pointer', points: [{ time, price }], text, color }); },
      async tf(interval) {
        document.dispatchEvent(new CustomEvent('coach:tf', { detail: interval }));
        await cc.load(interval);
      },
    };
  }

  const biggest = (candles) => candles.reduce((b, c) => (c.high - c.low > b.high - b.low ? c : b));
  const lastOf = (pts, type) => [...pts].reverse().find((p) => p.type === type);
  const meaning = { HH: 'higher high', HL: 'higher low', LH: 'lower high', LL: 'lower low', H: 'first swing high', L: 'first swing low' };

  const scripts = {
    lots: (T) => {
      const d = T.d, c = d.coach, last = d.candles.at(-1), big = biggest(d.candles.slice(-48)), range = big.high - big.low, secs = SECS[d.interval];
      return [
        { say: "In this lesson we'll learn what a move in gold is worth in real money. This chart shows gold against the US dollar, one candle per hour, for about the last two days.",
          do: () => { T.clear(); T.overlays([]); T.focus(48); } },
        { say: `Right now gold is at ${n2(last.close)}. That is the price of one ounce of gold, in dollars.`,
          do: () => T.point(last.time, last.close, `Now ${n2(last.close)}`, C.gold) },
        { say: `Look at the candle I'm highlighting. From its low to its high, gold moved ${dollars(range)} in just one hour.`,
          do: () => { T.clear(); T.add({ type: 'rect', points: [{ time: big.time - secs / 2, price: big.high }, { time: big.time + secs / 2, price: big.low }], color: C.gold }); T.point(big.time, big.high, `${n2(range)} $ range`, C.gold); } },
        { say: 'Here is the key formula. Profit or loss equals the price move, times one hundred, times your lot size. That is because one standard lot is one hundred ounces of gold.' },
        { say: `So on that candle, with the smallest lot of zero point zero one, the move was worth ${dollars(range)}. With zero point one lots it was worth ${dollars(range * 10)}. With one full lot, it was worth ${dollars(range * 100)}.` },
        { say: `On average, one hourly candle in gold moves about ${dollars(c.atr)} right now. That average is called the A T R, and we will use it later to place our stops.`,
          do: () => { T.clear(); T.add({ type: 'rect', points: [{ time: d.candles.at(-24).time, price: last.close + c.atr / 2 }, { time: last.time + secs * 4, price: last.close - c.atr / 2 }], color: C.blue, text: 'one ATR' }); } },
        { say: 'So remember: size comes from risk, never from hope. On a small account, start with zero point zero one lots. When you are ready, try the quick check on the right.', do: () => T.clear() },
      ];
    },

    topdown: (T) => {
      const c = T.d.coach, D = c.trends.daily, H = c.trends.h4, agree = D.direction === H.direction && D.direction !== 'sideways';
      return [
        { say: 'Every time we analyse gold, we go from the big picture down to the small one. First, the daily chart. Each candle here is one full day.',
          do: async () => { T.clear(); await T.tf('1day'); T.overlays(['ema']); T.focus(120); } },
        { say: `The yellow line is the fifty day moving average, and the blue line is the two hundred day. Price is ${D.price > D.ema50 ? 'above' : 'below'} the yellow line, so the daily trend is ${dirWord(D.direction)}.`,
          do: () => { const l = T.d.candles.at(-1); T.point(l.time, l.close, `D1 trend: ${D.direction}`, D.direction === 'down' ? C.down : C.up); } },
        { say: `Next, the four hour chart. Here the trend is ${dirWord(H.direction)}. ${agree ? `Both timeframes agree, so today we only look for ${D.direction === 'up' ? 'buys' : 'sells'}.` : "They don't agree, so the strategy says no trade for now. Waiting is also a decision."}`,
          do: async () => { T.clear(); await T.tf('4h'); T.overlays(['ema']); T.focus(120); const l = T.d.candles.at(-1); T.point(l.time, l.close, `H4 trend: ${H.direction}`, H.direction === 'down' ? C.down : C.up); } },
        { say: 'Last, the one hour chart. This is where we look for an entry, but only in the direction the bigger timeframes allow.',
          do: async () => { T.clear(); await T.tf('1h'); T.overlays(['ema']); T.focus(72); } },
        { say: `Timing matters too. In Zambia time, London opens around ten in the morning, and New York around three in the afternoon. The best hours are about three to seven in the afternoon, when both are open. Right now it is: ${c.session.name.replace(/[:+()]/g, ' ')}.` },
        { say: 'And avoid opening new trades just before big American news, like the jobs report on the first Friday of the month. It comes out at half past three in the afternoon, Zambia time.' },
      ];
    },

    structure: (T) => {
      const o = T.d.overlays, pts = o.structure, hi = lastOf(pts, 'high'), lo = lastOf(pts, 'low');
      const lows = pts.filter((p) => p.type === 'low').slice(-2), price = T.d.candles.at(-1).close;
      const steps = [
        { say: 'In this lesson we read the trend from swing points. A swing high is a peak with lower candles on both sides. A swing low is a dip with higher candles on both sides.',
          do: () => { T.clear(); T.overlays([]); T.focus(150); } },
        { say: 'I have now marked every swing. Green labels are higher highs and higher lows, which build an uptrend. Red labels are lower highs and lower lows, which build a downtrend.',
          do: () => T.overlays(['structure']) },
      ];
      if (hi) steps.push({ say: `This latest swing high, at ${n0(hi.price)}, is a ${meaning[hi.label]}.`, do: () => { T.clear(); T.point(hi.time, hi.price, hi.label, hi.label === 'HH' ? C.up : C.down); } });
      if (lo) steps.push({ say: `And this latest swing low, at ${n0(lo.price)}, is a ${meaning[lo.label]}.`, do: () => T.point(lo.time, lo.price, lo.label, lo.label === 'HL' ? C.up : C.down) });
      if (lows.length === 2) steps.push({ say: `If I connect the last two swing lows, you can see the direction clearly. The line is ${lows[1].price > lows[0].price ? 'rising, so buyers are stepping in higher each time' : 'falling, so sellers are pushing price lower each time'}.`,
        do: () => T.add({ type: 'trend', points: [{ time: lows[0].time, price: lows[0].price }, { time: lows[1].time, price: lows[1].price }], color: C.gold }) });
      steps.push({ say: `So the structure on this chart is ${o.structureBias}. ${o.bos ? `Price has also just broken structure ${o.bos.dir === 'up' ? 'upwards' : 'downwards'}, through ${n0(o.bos.level)}. That is often the first sign of a new move.` : ''}` });
      const e50 = o.ema50.at(-1)?.value;
      steps.push({ say: `Finally, we confirm with the moving averages. Price is ${price > e50 ? 'above' : 'below'} the fifty E M A, the yellow line. In an uptrend we want price above it, and the yellow line above the blue one.`,
        do: () => { T.clear(); T.overlays(['structure', 'ema']); } });
      return steps;
    },

    levels: (T) => {
      const d = T.d, c = d.coach, sr = d.overlays.sr, price = d.candles.at(-1).close, p = c.pivots;
      const strong = [...sr].sort((a, b) => b.touches - a.touches)[0];
      const nearest = [...sr].sort((a, b) => a.distance - b.distance)[0];
      const steps = [
        { say: 'Support is a price where buyers stepped in before. Resistance is a price where sellers did. Let me find them for you on the live chart.',
          do: () => { T.clear(); T.overlays([]); T.focus(140); } },
      ];
      if (strong) steps.push({ say: `This level, at ${n0(strong.price)}, has been touched ${strong.touches} times. The more touches, the stronger the level. It is ${strong.kind} because price is ${strong.kind === 'support' ? 'above' : 'below'} it right now.`,
        do: () => T.add({ type: 'hline', points: [{ time: d.candles.at(-1).time, price: strong.price }], color: strong.kind === 'support' ? C.up : C.down, text: `${strong.touches} touches` }) });
      steps.push({ say: 'Here are all the key levels the coach found. Green dashed lines are support. Red dashed lines are resistance. Thicker lines have more touches.',
        do: () => { T.clear(); T.overlays(['sr']); } });
      if (p) {
        steps.push({ say: `The purple lines are today's pivot points. They come from yesterday's high of ${n0(p.H)}, low of ${n0(p.L)}, and close of ${n0(p.C)}. The pivot is high plus low plus close, divided by three. That gives ${n2(p.P)}.`,
          do: () => T.overlays(['sr', 'pivots']) });
        steps.push({ say: `R one at ${n0(p.R1)} and S one at ${n0(p.S1)} are the next levels traders watch. Price often pauses or turns around these lines.` });
      }
      if (nearest) steps.push({ say: `Price is now about ${n0(nearest.distance)} dollars from the nearest level, at ${n0(nearest.price)}. We do not chase price. We let it come to our levels, and then we look for a signal.`,
        do: () => T.point(d.candles.at(-1).time, price, `Now ${n0(price)}`, C.gold) });
      return steps;
    },

    fib: (T) => {
      const d = T.d, f = d.overlays.fib, pts = d.overlays.structure, price = d.candles.at(-1).close;
      if (!f) return [{ say: 'There are not enough swing points on this chart yet to draw a Fibonacci retracement. Try again later.' }];
      const hi = lastOf(pts, 'high'), lo = lastOf(pts, 'low');
      const start = f.direction === 'up' ? lo : hi, end = f.direction === 'up' ? hi : lo;
      const lv = (r) => f.levels.find((l) => l.ratio === r).price;
      const zoneLo = Math.min(lv(0.382), lv(0.618)), zoneHi = Math.max(lv(0.382), lv(0.618));
      const where = price >= zoneLo && price <= zoneHi ? 'inside the golden zone. That is where we start paying attention' : f.direction === 'up' ? (price > zoneHi ? 'above the golden zone. So for now we wait for a pullback' : 'below the golden zone. The pullback is getting deep, so be careful') : (price < zoneLo ? 'below the golden zone. So for now we wait for a pullback' : 'above the golden zone. The pullback is getting deep, so be careful');
      return [
        { say: 'Trends move in waves. After a strong push, price usually pulls back before it continues. Fibonacci tells us how deep a normal pullback goes.',
          do: () => { T.clear(); T.overlays(['structure']); T.focus(120); } },
        { say: `Here is the latest swing on the four hour chart. Price moved ${f.direction} from ${n0(start.price)} to ${n0(end.price)}. That is a move of ${n0(f.range)} dollars.`,
          do: () => { T.focus(Math.max(60, d.candles.length - d.candles.findIndex((x) => x.time >= start.time) + 25)); T.point(start.time, start.price, 'Start', C.white); T.add({ type: 'trend', points: [{ time: start.time, price: start.price }, { time: end.time, price: end.price }], color: C.gold }); T.point(end.time, end.price, 'End', C.white); } },
        { say: 'Now I draw the Fibonacci retracement over that move. The lines are at twenty three point six, thirty eight point two, fifty, sixty one point eight, and seventy eight point six percent.',
          do: () => { T.clear(); T.add({ type: 'fib', points: [{ time: start.time, price: start.price }, { time: end.time, price: end.price }], color: C.gold }); } },
        { say: `The shaded band, between thirty eight point two and sixty one point eight percent, is the golden zone. Right now it runs from ${n0(zoneLo)} to ${n0(zoneHi)}. This is where our strategy waits for price to come back.` },
        { say: `Here is the formula. For a move ${f.direction}, the level equals the ${f.direction === 'up' ? 'high, minus' : 'low, plus'} the range times the ratio. So sixty one point eight percent is ${n0(end.price)} ${f.direction === 'up' ? 'minus' : 'plus'} ${n0(f.range)} times zero point six one eight, which is ${n2(lv(0.618))}.` },
        { say: `Price is at ${n0(price)}, which is ${where}. Remember, Fibonacci alone is not enough. We want it to line up with a support level or a pivot. That overlap is called confluence.`,
          do: () => { T.overlays(['sr']); T.point(d.candles.at(-1).time, price, 'Now', C.white); } },
      ];
    },

    atr: (T) => {
      const d = T.d, atr = d.overlays.atr, last = d.candles.at(-1), secs = SECS[d.interval], s = 1.5 * atr;
      return [
        { say: 'A stop loss must sit outside the normal noise of the market. To measure that noise, we use the Average True Range, or A T R.',
          do: () => { T.clear(); T.overlays([]); T.focus(48); } },
        { say: `The true range of a candle is its high minus its low, including any jump from the previous close. A T R is the average of the last fourteen. Right now, A T R on the one hour chart is ${dollars(atr)}.`,
          do: () => T.point(last.time, last.close, `ATR ${n2(atr)} $`, C.gold) },
        { say: `This band shows one and a half A T R above and below price, from ${n0(last.close - s)} to ${n0(last.close + s)}. A stop placed inside this band will often be hit by normal moves, even when your idea is right.`,
          do: () => T.add({ type: 'rect', points: [{ time: d.candles.at(-30).time, price: last.close + s }, { time: last.time + secs * 6, price: last.close - s }], color: '#f0a33a', text: '±1.5 ATR' }) },
        { say: `So our rule is: the stop goes beyond the zone, and never closer than one and a half A T R. Right now that is ${dollars(s)}.` },
        { say: `With zero point zero one lots, that stop risks about ${dollars(s)}. A wider stop simply means a smaller position, so the money at risk stays the same.`, do: () => T.overlays(['sr']) },
      ];
    },

    sizing: (T) => {
      const d = T.d, p = d.coach.plan, last = d.candles.at(-1);
      const sd = p.stopDist, td = Math.abs(p.target - p.entry);
      const exact = 10 / (sd * 100), lots = Math.floor(exact * 100) / 100;
      return [
        { say: 'Now the most important lesson: how much to risk. The rule is one percent of your account on each trade. Never more than two percent.',
          do: () => { T.clear(); T.overlays([]); T.focus(60); } },
        { say: `Here is a sample ${p.direction === 'BUY' ? 'buy' : 'sell'} plan from the live data. Entry at ${n0(p.entry)}. Stop loss at ${n0(p.stop)}. Target at ${n0(p.target)}.`,
          do: () => {
            T.add({ type: 'hline', points: [{ time: last.time, price: p.entry }], color: C.white, text: 'Entry' });
            T.add({ type: 'hline', points: [{ time: last.time, price: p.stop }], color: C.down, text: 'Stop' });
            T.add({ type: 'hline', points: [{ time: last.time, price: p.target }], color: C.up, text: 'Target' });
          } },
        { say: `The stop is ${dollars(sd)} away. The target is ${dollars(td)} away. Reward to risk is ${n2(td)} divided by ${n2(sd)}, which is ${n2(p.rr)} to one.`,
          do: () => T.add({ type: 'rect', points: [{ time: last.time, price: p.entry }, { time: last.time + SECS[d.interval] * 12, price: p.target }], color: C.up }) },
        { say: `Position size equals your risk money, divided by the stop distance times one hundred. On a one thousand dollar account, one percent is ten dollars. Ten divided by ${n0(sd * 100)} is ${exact.toFixed(3)} lots. ${lots >= 0.01 ? `We round down, to ${lots.toFixed(2)} lots.` : 'That is smaller than the minimum of zero point zero one lots, so on a one thousand dollar account this trade is too big. You would skip it.'}`,
          do: () => T.add({ type: 'rect', points: [{ time: last.time, price: p.entry }, { time: last.time + SECS[d.interval] * 12, price: p.stop }], color: C.down }) },
        { say: `Now the honest part. On a one hundred dollar account, even the smallest lot risks ${dollars(sd)}. That is ${n0(sd)} percent of the account on one trade, far above our rule. That is why a small account should use a cent account, or practise on demo while it grows.` },
        { say: 'Here is the good news. At two to one, you only need to win one trade in three to break even. Small, steady risk, and only good setups. That is how a small account grows over time.' },
      ];
    },

    checklist: (T) => {
      const d = T.d, c = d.coach, last = d.candles.at(-1), closed = d.candles.at(-2), p = c.plan;
      const yes = (k) => (k.pass ? 'Pass.' : 'Fail.');
      const say = {
        session: (k) => `Rule one, the session. ${k.detail.replace(/[:+()]/g, ' ')}. ${yes(k)}`,
        htf: (k) => `Rule two, the bias. The daily trend is ${c.trends.daily.direction} and the four hour trend is ${c.trends.h4.direction}. ${k.pass ? 'They agree.' : 'They do not agree.'} ${yes(k)}`,
        structure: (k) => `Rule three, structure on the one hour chart. ${k.detail}. ${yes(k)}`,
        zone: (k) => `Rule four, the zone. We need at least two reasons at the same price. ${k.pass ? `We have: ${c.confluences.join(', and ')}.` : 'Right now price is between levels.'} ${yes(k)}`,
        trigger: (k) => `Rule five, the trigger candle. The last closed candle shows: ${k.detail}. ${yes(k)}`,
        rr: (k) => `Rule six, reward to risk. With the stop at ${n0(p.stop)} and the target at ${n0(p.target)}, it is ${n2(p.rr)} to one. ${yes(k)}`,
        size: (k) => `Rule seven, size. ${k.pass ? `Your lot size fits inside one percent risk. ${yes(k)}` : `On your balance, even zero point zero one lots risks more than one percent. ${yes(k)}`}`,
      };
      const act = {
        session: () => { T.clear(); T.overlays([]); T.focus(72); },
        htf: () => T.overlays(['ema']),
        structure: () => T.overlays(['structure']),
        zone: () => { T.overlays(['sr', 'pivots', 'fib']); T.point(last.time, last.close, 'Price now', C.gold); },
        trigger: () => { T.clear(); T.point(closed.time, closed.high, c.pattern.name, C.white); },
        rr: () => { T.clear(); T.overlays(['plan']); },
        size: () => {},
      };
      return [
        { say: "Let's run the full Gold Trend Pullback checklist on the live market, one rule at a time.", do: () => { T.clear(); T.overlays([]); } },
        ...c.checks.map((k) => ({ say: say[k.id](k), do: act[k.id] })),
        { say: `${c.passed} out of seven rules pass. The verdict is: ${c.verdict.split(':')[0]}. ${c.passed === c.total ? 'This is a valid setup. Write it in your journal before you place it.' : 'So we wait. Most of the time the answer is no trade, and that patience is what protects your money.'}`,
          do: () => T.overlays(['sr', 'structure', 'plan']) },
      ];
    },
  };

  // NCI (your coach's course): read the live structure out loud and point at it.
  scripts.nci = (T) => {
    const N = T.d.overlays && T.d.overlays.nci;
    if (!N || !N.state) return [{ say: 'The structure needs a bit more history to read. Try again in a moment.', do: null }];
    const s = N.state, last = T.d.candles.at(-1);
    const lastPat = N.patterns.at(-1), lastCandle = N.candles.at(-1);
    const names = { maru: 'Maru', smaru: 'special Maru', pinbar: 'Pinbar', doji: 'Doji' };
    return [
      { say: 'Let me turn on the N C I view. M is a Maru, S M a special Maru, P a Pinbar and D a Doji, in the colours from your course.', do: () => { T.overlays(['nci']); T.focus(120); } },
      lastCandle ? { say: `The latest marked candle is a ${names[lastCandle.type]}${lastCandle.dir ? ', pointing ' + lastCandle.dir : ''}.`, do: () => T.point(lastCandle.time, last.close, names[lastCandle.type], C.gold) } : null,
      { say: `Right now the trend on this chart is ${dirWord(s.trend)}. The key level that protects it is ${n0(s.kl)}. While price stays ${s.trend === 'up' ? 'above' : 'below'} it, the trend is still ${dirWord(s.trend)}.`, do: () => T.add({ type: 'hline', points: [{ time: last.time, price: s.kl }], color: '#ff9f7a', text: 'KL' }) },
      { say: `The recent ${s.trend === 'up' ? 'high' : 'low'} is ${n0(s.recent)}. A valid breakout of it continues the trend. A valid breakout of the key level changes the trend.`, do: () => T.add({ type: 'hline', points: [{ time: last.time, price: s.recent }], color: C.blue, text: 'recent' }) },
      s.range ? { say: `Careful: price is inside a ${s.range.kind} range between ${n0(s.range.low)} and ${n0(s.range.high)}. Your coach says skip the range and wait for a valid breakout.`, do: () => T.add({ type: 'rect', points: [{ time: s.range.time, price: s.range.high }, { time: last.time, price: s.range.low }], color: C.purple, text: 'RANGE' }) } : { say: 'There is no range right now, so the structure is clear to read.', do: null },
      lastPat ? { say: `The last valid pattern was ${lastPat.name}, ${lastPat.dir}. That is the confirmation we wait for at a key zone.`, do: () => T.point(lastPat.time, last.close, lastPat.code, lastPat.dir === 'up' ? C.up : C.down) } : null,
      { say: 'The routine: H1 for the condition, M15 for the zone and the entry, stop behind the key level, target the recent high or low with at least two to one.', do: null },
    ].filter(Boolean);
  };

  // Live coach page: top-down read, then the checklist.
  scripts.dashboard = (T) => [...scripts.topdown(T).slice(0, 4), ...scripts.checklist(T)];

  // Lessons without a hand-written script: summary, then each key point, on the lesson's chart.
  function forLesson(lesson, T) {
    const intro = { say: `Lesson ${lesson.id}: ${lesson.title}. In simple words: ${lesson.simple}`, do: () => { T.clear(); T.overlays(lesson.chart.overlays); T.focus(120); } };
    if (lesson.script && scripts[lesson.script]) return [intro, ...scripts[lesson.script](T)];
    const last = T.d.candles.at(-1);
    return [intro,
      ...lesson.keyPoints.map((k, i) => ({ say: k, do: i === 0 ? () => T.point(last.time, last.close, 'price now', C.gold) : null })),
      ...(lesson.examples ? [{ say: 'Now let me show you real examples from the past few weeks, so you can see this in action.', do: () => T.clear() }] : []),
    ];
  }

  return { teacher, scripts, forLesson };
})();
