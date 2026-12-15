// The full Gold Coach course: 22 short lessons in 6 modules, written in plain English.
// Each lesson: simple = one-line summary, keyPoints = what the voice teacher stresses,
// examples = which real history examples to show (see services/examples.js), quiz = 2-3 questions.
// `script` points to a hand-written voice walkthrough in public/js/lesson-scripts.js (others use the generic one).
module.exports = [
  // ───────────── Module 1: Foundations ─────────────
  {
    id: 1, module: 'Foundations', title: 'What gold trading really is',
    simple: 'You are betting on whether the price of gold goes up or down. You win or lose the difference.',
    goal: 'Understand buy, sell, spread and how money is made or lost, before anything else.',
    chart: { interval: '1day', overlays: [] },
    body: `
      <p><b>XAU/USD</b> is the price of <b>one ounce of gold in US dollars</b>. "XAU" is the code for gold, "USD" is the dollar.</p>
      <p>You can make money two ways:</p>
      <ul>
        <li><b>BUY</b> (also called "go long") if you think the price will <b>rise</b>. You profit if it goes up.</li>
        <li><b>SELL</b> (also called "go short") if you think the price will <b>fall</b>. You profit if it goes down.</li>
      </ul>
      <p>Think of it like buying maize at the market before the price goes up, then selling it later. With gold you can also do the opposite: sell first, buy back cheaper.</p>
      <p><b>The spread</b> is the small gap between the buy price and the sell price, usually 20 to 50 cents on gold. You pay it every time you open a trade, so every trade starts slightly negative. That is why fewer, better trades win.</p>
      <p><b>The truth about making money:</b> most beginners lose because they trade too often, too big, and without a plan. This course gives you one plan, teaches you to size small, and shows you real past examples, including the ones that failed.</p>`,
    keyPoints: [
      'Buy if you expect gold to go up. Sell if you expect it to go down.',
      'You pay a small spread on every trade, so trading less often is cheaper.',
      'Professional traders lose many trades. They win because their wins are bigger than their losses.',
    ],
    formulas: ['Profit (buy) = (exit price − entry price) × ounces', 'Profit (sell) = (entry price − exit price) × ounces'],
    quiz: [
      { q: 'You think gold will fall. What do you do?', options: ['Buy', 'Sell', 'Nothing, you can only profit when it rises'], answer: 1, explain: 'Selling (going short) profits when the price falls.' },
      { q: 'What is the spread?', options: ['A fee you pay on every trade', 'Your profit', 'A type of chart'], answer: 0, explain: 'The spread is the gap between the buy and sell price. You pay it each time you open a trade.' },
    ],
    practice: 'Look at the daily chart. Over the last month, did gold mostly go up, down or sideways? Would buying or selling have been easier?',
    examples: null,
  },
  {
    id: 2, module: 'Foundations', title: 'Reading candlesticks',
    simple: 'Each candle is one period of time. It shows where price started, ended, and how far it travelled.',
    goal: 'Read any candle in one second: open, close, high, low, and who won.',
    chart: { interval: '1h', overlays: [] },
    body: `
      <p>Every candle tells a small story of one time period (one hour on an H1 chart, one day on a D1 chart).</p>
      <ul>
        <li><b>Body</b>: from the <b>open</b> price to the <b>close</b> price.</li>
        <li><b>Wicks</b> (thin lines): the <b>highest</b> and <b>lowest</b> price reached.</li>
        <li><b class="win">Green</b> candle: closed higher than it opened. Buyers won that hour.</li>
        <li><b class="loss">Red</b> candle: closed lower than it opened. Sellers won.</li>
      </ul>
      <p><b>Big body, small wicks</b> = one side was in full control. <b>Long wick</b> = price went there but was pushed back, which shows rejection. We use this later for entries.</p>
      <p>The size of a candle (high minus low) tells you how much gold moved. Below are the biggest hourly candles from recent history.</p>`,
    keyPoints: [
      'The body runs from open to close. The wicks show the high and the low.',
      'Green means buyers won the period. Red means sellers won.',
      'A long wick means price was rejected from that area.',
    ],
    formulas: ['Candle range = High − Low', 'Body size = |Close − Open|'],
    quiz: [
      { q: 'A candle opens at 4300 and closes at 4290. What colour is it?', options: ['Green', 'Red'], answer: 1, explain: 'It closed lower than it opened, so sellers won: red.' },
      { q: 'A candle has a long lower wick. What does that show?', options: ['Sellers pushed price down but buyers pushed it back up', 'Price never went down', 'The market was closed'], answer: 0, explain: 'The long lower wick means price visited lower prices but was rejected.' },
    ],
    practice: 'Find the candle with the longest lower wick on the chart. Did price go up after it?',
    examples: 'candles',
  },
  {
    id: 3, module: 'Foundations', title: 'Lots: how much money each move is worth', script: 'lots',
    simple: '0.01 lot means every 1 dollar move in gold makes or loses you 1 dollar.',
    goal: 'Know exactly what a move costs you before you click buy or sell.',
    chart: { interval: '1h', overlays: ['ema'] },
    body: `
      <p>Brokers sell gold in <b>lots</b>. <b>1.00 lot = 100 ounces</b>. That makes the maths easy:</p>
      <ul>
        <li><b>1.00 lot</b>: every $1 move = <b>$100</b></li>
        <li><b>0.10 lot</b>: every $1 move = <b>$10</b></li>
        <li><b>0.01 lot</b> (the smallest): every $1 move = <b>$1</b></li>
      </ul>
      <p>Gold often moves <b>$10 to $25 in one hour</b>. So even 0.01 lot can swing $10 to $25 in an hour. On a $100 account, that is 10 to 25 percent. This is why we always size from risk.</p>`,
    keyPoints: ['One lot is one hundred ounces.', 'Profit or loss equals the move, times one hundred, times the lots.', 'Size comes from risk, never from hope.'],
    formulas: ['Profit/Loss ($) = price move ($) × 100 × lots', 'Example: buy 0.02 lot at 4300, sell at 4312 → 12 × 100 × 0.02 = $24'],
    quiz: [
      { q: 'You buy 0.01 lot and gold falls $15. What do you lose?', options: ['$1.50', '$15', '$150'], answer: 1, explain: '15 × 100 × 0.01 = $15.' },
      { q: 'You sell 0.05 lot at 4310 and buy back at 4290. Profit?', options: ['$20', '$100', '$1,000'], answer: 1, explain: '20 × 100 × 0.05 = $100.' },
    ],
    practice: 'Find the biggest hourly candle in the last day and work out what 0.01 lot would have made or lost on it.',
    examples: 'candles',
  },
  {
    id: 4, module: 'Foundations', title: 'Leverage and margin without the confusion',
    simple: 'Leverage lets you open a big trade with a small deposit. It does not make the trade less risky.',
    goal: 'Understand margin, leverage and why a margin call happens.',
    chart: { interval: '1day', overlays: [] },
    body: `
      <p>To control 1 lot (100 oz × $4,300 = $430,000 of gold) you do not need $430,000. The broker lends you the rest. That is <b>leverage</b>.</p>
      <p>The money the broker locks while your trade is open is called <b>margin</b>.</p>
      <ul>
        <li>With 1:500 leverage, 0.01 lot of gold (1 oz ≈ $4,300) needs about <b>$8.60</b> margin.</li>
        <li>With 1:100, the same trade needs about <b>$43</b>.</li>
      </ul>
      <p><b>Important:</b> leverage changes how much margin is locked, <b>not</b> how much you win or lose per dollar. 0.01 lot still gains or loses $1 per $1 move, at any leverage.</p>
      <p>If losses eat your free money, the broker closes your trades. That is a <b>margin call / stop out</b>. A stop loss and small size stop this from ever happening.</p>`,
    keyPoints: ['Leverage means the broker lends you most of the trade.', 'Margin is the deposit locked while a trade is open.', 'Leverage does not change your profit or loss per dollar. Lot size does.'],
    formulas: ['Margin = price × 100 × lots ÷ leverage', 'Example: 4300 × 100 × 0.01 ÷ 500 = $8.60'],
    quiz: [
      { q: 'Gold is 4300, you open 0.01 lot at 1:100 leverage. Margin needed?', options: ['$4.30', '$43', '$430'], answer: 1, explain: '4300 × 100 × 0.01 ÷ 100 = $43.' },
      { q: 'Does higher leverage make each $1 move worth more?', options: ['Yes', 'No, only lot size changes that'], answer: 1, explain: 'Profit per $1 depends on lots. Leverage only changes margin.' },
    ],
    practice: 'Check your broker: what leverage do you have, and how much margin does 0.01 lot of gold need right now?',
    examples: null,
  },

  // ───────────── Module 2: Reading the market ─────────────
  {
    id: 5, module: 'Reading the market', title: 'When gold moves: sessions in Zambia time',
    simple: 'Gold moves most between about 15:00 and 19:00 Zambia time. The quiet hours waste your time.',
    goal: 'Trade at the hours when gold actually moves, and avoid news traps.',
    chart: { interval: '1h', overlays: [] },
    body: `
      <p>Gold trades almost 24 hours from Monday to Friday, but it does not move the same all day. In <b>Zambia time (CAT)</b>:</p>
      <ul>
        <li><b>Asian session</b> 01:00 to 10:00: usually slow and sideways.</li>
        <li><b>London</b> about 10:00 to 19:00 (09:00 to 18:00 in the northern summer).</li>
        <li><b>New York</b> about 15:00 to 24:00 (14:00 to 23:00 in summer).</li>
        <li><b>Best window: 15:00 to 19:00</b>, when London and New York are both open.</li>
      </ul>
      <p><b>News</b>: big US reports (jobs report "NFP" on the first Friday, inflation "CPI", Fed rate decisions) come out at 15:30 or 21:00 CAT. Price can jump $20 to $40 in minutes. Do not open a new trade in the 30 minutes before.</p>
      <p>The chart below measures this from real history: the average size of an hourly candle for each hour of the day.</p>`,
    keyPoints: ['London opens around ten in the morning, New York around three in the afternoon, Zambia time.', 'The best window is about three to seven in the afternoon.', 'Avoid opening trades just before big American news.'],
    formulas: ['Average hourly range per hour = Σ (High − Low) ÷ number of candles in that hour'],
    quiz: [
      { q: 'Which window is best for trading gold from Zambia?', options: ['03:00 to 07:00', '15:00 to 19:00', '22:00 to 02:00'], answer: 1, explain: 'London and New York overlap from about 15:00 to 19:00 CAT.' },
      { q: 'The NFP jobs report is out at 15:30. It is 15:10. What do you do?', options: ['Open a trade quickly', 'Wait until after the news', 'Double your lot size'], answer: 1, explain: 'News can jump price through your stop. Wait.' },
    ],
    practice: 'Look at the "average move by hour" bars. Which three hours move the most? Put a reminder on your phone for that window.',
    examples: 'sessions',
  },
  {
    id: 6, module: 'Reading the market', title: 'Timeframes: always start from the big picture', script: 'topdown',
    simple: 'Look at the daily chart first, then the 4-hour, then the 1-hour. The big chart is the boss.',
    goal: 'Use the same top-down routine every time you open the chart.',
    chart: { interval: '4h', overlays: ['ema'] },
    body: `
      <p>The same market looks different on each timeframe. A fall on the 1-hour chart can be a small dip inside a big rise on the daily chart.</p>
      <ol>
        <li><b>D1 (daily)</b>: what is the main direction?</li>
        <li><b>H4 (4-hour)</b>: does it agree? Where are the big levels?</li>
        <li><b>H1 (1-hour)</b>: wait for price to come to a level, then look for an entry.</li>
      </ol>
      <p>If D1 and H4 point the same way, that is your direction for the day. If they disagree, <b>you do not trade</b>. That one rule removes many bad trades.</p>`,
    keyPoints: ['Daily first, then four hour, then one hour.', 'If daily and four hour agree, trade only in that direction.', 'If they disagree, there is no trade.'],
    formulas: ['Bias = D1 trend AND H4 trend (both up → buys only, both down → sells only)'],
    quiz: [
      { q: 'D1 is up, H4 is falling hard. What does the strategy say?', options: ['Sell on H1', 'Buy on H1', 'No trade until they agree'], answer: 2, explain: 'Both higher timeframes must agree.' },
      { q: 'Which chart do you check first?', options: ['M15', 'H1', 'D1'], answer: 2, explain: 'Always start with the daily chart.' },
    ],
    practice: 'Switch the dashboard between D1, H4 and H1. Write the trend you see on each before reading the coach panel.',
    examples: null,
  },
  {
    id: 7, module: 'Reading the market', title: 'Trend with moving averages',
    simple: 'If price stays above the yellow 50 EMA line, buyers are in charge. Below it, sellers are.',
    goal: 'Use the 50 and 200 EMA as a quick trend filter.',
    chart: { interval: '4h', overlays: ['ema'] },
    body: `
      <p>A <b>moving average</b> is the average closing price of the last few candles, drawn as a line. It smooths out the noise.</p>
      <p>We use the <b>EMA</b> (exponential moving average), which reacts a bit faster to new prices.</p>
      <ul>
        <li><b>Price above EMA 50</b> and <b>EMA 50 above EMA 200</b> → uptrend.</li>
        <li><b>Price below EMA 50</b> and <b>EMA 50 below EMA 200</b> → downtrend.</li>
        <li>Price crossing back and forth → sideways. Stay careful.</li>
      </ul>
      <p>In a trend, price often pulls back to the EMA 50 and bounces. That is one of our zone ingredients.</p>
      <p>The examples show times price crossed the EMA 50 on the 4-hour chart. Some started big trends. Some faded quickly.</p>`,
    keyPoints: ['Price above the fifty E M A means buyers are in control.', 'The fifty above the two hundred confirms the uptrend.', 'Many crosses in a short time means a sideways market.'],
    formulas: ['EMA today = close × k + EMA yesterday × (1 − k)', 'k = 2 ÷ (period + 1) → for EMA 50, k = 0.0392'],
    quiz: [
      { q: 'Price is below EMA 50 and EMA 50 is below EMA 200. Trend?', options: ['Up', 'Down', 'Sideways'], answer: 1, explain: 'Both conditions point down.' },
      { q: 'Price has crossed the EMA 50 six times this week. What does that suggest?', options: ['Strong trend', 'Sideways, choppy market', 'Guaranteed breakout'], answer: 1, explain: 'Frequent crosses mean no clear trend.' },
    ],
    practice: 'On H4, count how many times price crossed the EMA 50 in the last two weeks.',
    examples: 'trend',
  },
  {
    id: 8, module: 'Reading the market', title: 'Market structure: higher highs and higher lows', script: 'structure',
    simple: 'An uptrend makes higher highs and higher lows, like stairs going up.',
    goal: 'Read trend from swing points, not from feelings.',
    chart: { interval: '4h', overlays: ['structure', 'ema'] },
    body: `
      <p>A <b>swing high</b> is a peak with lower candles on each side. A <b>swing low</b> is a dip with higher candles on each side. The coach marks them for you.</p>
      <ul>
        <li><b>Uptrend</b>: higher highs (HH) and higher lows (HL), like stairs going up.</li>
        <li><b>Downtrend</b>: lower highs (LH) and lower lows (LL), stairs going down.</li>
        <li><b>Range</b>: mixed labels. Price bounces between two levels.</li>
      </ul>
      <p>In an uptrend, each <b>higher low</b> is where buyers stepped in again. Those are the places we want to buy.</p>`,
    keyPoints: ['Higher highs and higher lows make an uptrend.', 'Lower highs and lower lows make a downtrend.', 'In an uptrend we buy near the higher lows, not at the highs.'],
    formulas: ['Uptrend = last high > previous high AND last low > previous low'],
    quiz: [
      { q: 'Lows: 4250 then 4232. Highs: 4310 then 4295. Structure?', options: ['Uptrend', 'Downtrend', 'Range'], answer: 1, explain: 'Each high and low is lower than before.' },
      { q: 'In an uptrend, where is the best place to buy?', options: ['At a new high', 'Near a higher low after a pullback', 'Anywhere'], answer: 1, explain: 'Buy the dip at the higher low, not the top.' },
    ],
    practice: 'On H4, follow the labels from left to right. Where did the last trend change happen?',
    examples: 'structure',
  },
  {
    id: 9, module: 'Reading the market', title: 'Break of structure: when the trend changes',
    simple: 'When price closes beyond the last swing point, the balance of power may be changing.',
    goal: 'Spot a break of structure (BOS) and know what to do (and not do) with it.',
    chart: { interval: '1h', overlays: ['structure'] },
    body: `
      <p>A <b>break of structure (BOS)</b> happens when a candle <b>closes</b> above the last swing high (bullish) or below the last swing low (bearish).</p>
      <ul>
        <li>A BOS <b>in the trend direction</b> confirms the trend is still alive.</li>
        <li>A BOS <b>against the trend</b> is the first warning the trend may be ending.</li>
      </ul>
      <p><b>Do not jump in on the breakout candle.</b> Price usually comes back to retest. We wait for that pullback and an entry signal.</p>
      <p>The examples show real breaks from the past weeks, including ones that did not follow through.</p>`,
    keyPoints: ['A close beyond the last swing point is a break of structure.', 'A break with the trend confirms it. A break against the trend is a warning.', 'We do not chase the break. We wait for the pullback.'],
    formulas: ['Bullish BOS: close > last swing high', 'Bearish BOS: close < last swing low'],
    quiz: [
      { q: 'Uptrend. Price closes below the last higher low. This is…', options: ['A bullish BOS', 'A warning the uptrend may be ending', 'A buy signal'], answer: 1, explain: 'Breaking the last HL in an uptrend is a bearish break of structure.' },
      { q: 'After a bullish BOS, what does the strategy do?', options: ['Buy immediately at the breakout', 'Wait for a pullback and entry candle'], answer: 1, explain: 'Breakouts often retest. Patience gives a better price and a tighter stop.' },
    ],
    practice: 'Find the last BOS on H1. Did price pull back afterwards?',
    examples: 'bos',
  },

  // ───────────── Module 3: Key levels ─────────────
  {
    id: 10, module: 'Key levels', title: 'Support and resistance', script: 'levels',
    simple: 'Support is a floor where buyers stepped in before. Resistance is a ceiling where sellers did.',
    goal: 'Mark the few levels that matter and let price come to you.',
    chart: { interval: '1h', overlays: ['sr'] },
    body: `
      <p><b>Support</b> is a price where price turned up before. <b>Resistance</b> is a price where it turned down. Traders remember these prices, so price often reacts there again.</p>
      <p>The coach finds levels automatically: it collects swing highs and lows and groups those within about 0.6 × ATR of each other. More touches = stronger level.</p>
      <ul>
        <li>Levels are <b>zones</b>, not exact lines. Gold often pokes a few dollars through.</li>
        <li>The more times a level is hit, the weaker it can become. Eventually it breaks.</li>
      </ul>
      <p>The examples show real times price came back to an old level, and what happened next.</p>`,
    keyPoints: ['Support is a floor, resistance is a ceiling.', 'More touches make a level stronger.', 'Levels are zones, not exact prices.'],
    formulas: ['Level = average of swing points within 0.6 × ATR of each other', 'Strength = number of touches'],
    quiz: [
      { q: 'Price turned up at 4,250 three times. 4,250 is…', options: ['Support', 'Resistance', 'A pivot'], answer: 0, explain: 'Price turned up there, so it is support.' },
      { q: 'Gold dips to 4,247 then closes back above a 4,250 support. Did support fail?', options: ['Yes, it broke', 'No, levels are zones and a small poke is normal'], answer: 1, explain: 'A close back above shows the zone held.' },
    ],
    practice: 'Find the level with the most touches on the chart. Is price above it (support) or below it (resistance)?',
    examples: 'levels',
  },
  {
    id: 11, module: 'Key levels', title: 'Breakout and retest: old ceiling becomes new floor',
    simple: 'When price breaks through resistance, that old ceiling often becomes the new floor.',
    goal: 'Use breakout retests, one of the cleanest entries in gold.',
    chart: { interval: '1h', overlays: ['sr'] },
    body: `
      <p>When price breaks above resistance and closes there, many traders who sold at that level are now losing. When price comes back to it, some of them buy back to get out, and new buyers step in. So <b>old resistance often becomes new support</b>. It works the same way downwards.</p>
      <ol>
        <li>Price breaks a level with a clear close beyond it.</li>
        <li>Wait. Do not chase.</li>
        <li>Price comes back to the level (the <b>retest</b>).</li>
        <li>An entry candle forms on the level → that is the trade.</li>
      </ol>
      <p>If price closes back through the level, the breakout was <b>false</b>. Your stop goes beyond the level to protect you.</p>`,
    keyPoints: ['Old resistance often becomes new support after a breakout.', 'Wait for price to come back to the level.', 'If it closes back through, the breakout was false.'],
    formulas: ['Breakout: close > level + 0.3 × ATR', 'Retest: price returns within 0.5 × ATR of the level'],
    quiz: [
      { q: 'Resistance at 4,300 breaks. Price comes back to 4,302. What is 4,300 now?', options: ['Resistance', 'Possible new support'], answer: 1, explain: 'Role reversal: old resistance can act as support.' },
      { q: 'During the retest, price closes at 4,285, well below 4,300. What happened?', options: ['A false breakout', 'A strong buy signal'], answer: 0, explain: 'Closing back below the level means the breakout failed.' },
    ],
    practice: 'Look for a level that price broke in the last week. Did it come back to test it?',
    examples: 'breakout',
  },
  {
    id: 12, module: 'Key levels', title: 'Daily pivot points',
    simple: 'Pivots are levels made from yesterday’s high, low and close. Many traders watch them, so price often reacts.',
    goal: 'Calculate pivots yourself and use them as extra confluence.',
    chart: { interval: '1h', overlays: ['pivots'] },
    body: `
      <p>Pivot points are calculated from <b>yesterday's high (H), low (L) and close (C)</b>. They give you ready-made levels for today.</p>
      <ul>
        <li><b>P</b> (the pivot): the balance point of yesterday.</li>
        <li><b>R1, R2</b>: possible resistance above.</li>
        <li><b>S1, S2</b>: possible support below.</li>
      </ul>
      <p>Pivots are most useful when they land near a support/resistance level or a Fibonacci level. On their own they break often, as the examples show.</p>`,
    keyPoints: ['The pivot is high plus low plus close, divided by three.', 'R1 and S1 are the next levels above and below.', 'Pivots work best when they line up with other levels.'],
    formulas: ['P = (H + L + C) ÷ 3', 'R1 = 2P − L     S1 = 2P − H', 'R2 = P + (H − L)     S2 = P − (H − L)'],
    quiz: [
      { q: 'Yesterday H = 4320, L = 4280, C = 4310. Pivot P?', options: ['4300', '4303.33', '4310'], answer: 1, explain: '(4320 + 4280 + 4310) ÷ 3 = 4303.33' },
      { q: 'Same day: what is S1? (S1 = 2P − H)', options: ['4286.67', '4280', '4296.67'], answer: 0, explain: '2 × 4303.33 − 4320 = 4286.67' },
    ],
    practice: 'Work out today’s pivot from yesterday’s numbers yourself, then compare with the dashboard.',
    examples: 'pivots',
  },
  {
    id: 13, module: 'Key levels', title: 'Fibonacci pullbacks: where trends breathe', script: 'fib',
    simple: 'After a strong move, price often pulls back 38 to 62 percent before continuing.',
    goal: 'Know how deep a normal pullback goes, so you buy dips instead of chasing.',
    chart: { interval: '4h', overlays: ['fib', 'structure'] },
    body: `
      <p>Trends move in waves: a push, a pullback, another push. Fibonacci ratios measure the pullback.</p>
      <ul>
        <li>23.6%: shallow pullback, strong trend.</li>
        <li><b>38.2% to 61.8%: the "golden zone"</b>, where our strategy looks for entries.</li>
        <li>78.6%: deep, the trend is getting weak.</li>
        <li>Beyond 100%: the move is cancelled.</li>
      </ul>
      <p>Fibonacci on its own is not a reason to trade. It is powerful when it lines up with support or a pivot. The examples include pullbacks that kept going, so you see why we need more than one reason.</p>`,
    keyPoints: ['Draw from the start of the move to the end.', 'The golden zone is between thirty eight and sixty two percent.', 'Fibonacci needs another reason at the same price.'],
    formulas: ['Uptrend level = High − (High − Low) × ratio', 'Downtrend level = Low + (High − Low) × ratio', 'Example: Low 4200, High 4300 → 61.8% = 4300 − 100 × 0.618 = 4238.20'],
    quiz: [
      { q: 'Leg up from 4250 to 4330. Where is the 50% retracement?', options: ['4290', '4280', '4300'], answer: 0, explain: '4330 − 80 × 0.5 = 4290' },
      { q: 'Price pulls back past the 100% level. What does it mean?', options: ['Perfect entry', 'The move is cancelled'], answer: 1, explain: 'Beyond 100% the whole leg is undone.' },
    ],
    practice: 'Does the golden zone on the chart overlap any support level or pivot? That overlap is where you would wait.',
    examples: 'fib',
  },
  {
    id: 14, module: 'Key levels', title: 'Confluence: stacking reasons together',
    simple: 'One reason is a guess. Two or three reasons at the same price is a plan.',
    goal: 'Only trade zones where at least two tools agree.',
    chart: { interval: '1h', overlays: ['sr', 'pivots', 'fib', 'ema'] },
    body: `
      <p><b>Confluence</b> means several tools point at the same price. Each tool on its own fails often. Together they are much more reliable.</p>
      <p>Our zone ingredients:</p>
      <ul>
        <li>Support/resistance level (most important)</li>
        <li>Fibonacci golden zone 38.2–61.8%</li>
        <li>Daily pivot (P, S1, R1…)</li>
        <li>EMA 50 on H1</li>
      </ul>
      <p><b>Rule: at least 2 ingredients within about 0.75 × ATR of each other.</b> The examples are real trades the strategy found in history, each with its confluences listed.</p>`,
    keyPoints: ['Confluence means two or more reasons at the same price.', 'Support and resistance is the most important ingredient.', 'We need at least two ingredients close together.'],
    formulas: ['Zone is valid if ≥ 2 of: S/R, Fib 38.2–61.8%, pivot, EMA 50 are within 0.75 × ATR of price'],
    quiz: [
      { q: 'Price is at a 4-touch support and the 61.8% Fibonacci. Confluences?', options: ['1', '2', '0'], answer: 1, explain: 'Support + Fibonacci = 2 confluences.' },
      { q: 'Price is at a pivot only. Trade?', options: ['Yes', 'No, we need 2 reasons'], answer: 1, explain: 'One reason is not enough.' },
    ],
    practice: 'Turn on all overlays on the dashboard. Find a price where two or more lines meet.',
    examples: 'backtest',
  },

  // ───────────── Module 4: Entries and exits ─────────────
  {
    id: 15, module: 'Entries and exits', title: 'Entry candles: engulfing and pin bars',
    simple: 'Wait for a candle that shows the market turning your way before you enter.',
    goal: 'Recognise the three entry candles we use, and why one candle is never enough.',
    chart: { interval: '1h', overlays: ['sr'] },
    body: `
      <p>A zone tells you <b>where</b>. An entry candle tells you <b>when</b>.</p>
      <ul>
        <li><b>Bullish engulfing</b>: a green body that fully covers the previous red body. Buyers took over.</li>
        <li><b>Pin bar / hammer</b>: small body, long lower wick (at least 2× the body). Sellers pushed down and were rejected.</li>
        <li><b>Strong close</b>: a big-body candle closing in your direction from the zone.</li>
      </ul>
      <p>For sells it is the mirror image (bearish engulfing, shooting star). Enter at the <b>close</b> of the signal candle, never before it closes.</p>
      <p>The examples show signal candles at levels, the ones that worked and the ones that failed.</p>`,
    keyPoints: ['The zone tells you where, the candle tells you when.', 'Engulfing, pin bar, or a strong close from the zone.', 'Enter only after the candle closes.'],
    formulas: ['Engulfing: body today covers body yesterday', 'Pin bar: wick ≥ 2 × body and wick ≥ 55% of candle'],
    quiz: [
      { q: 'At support, the current candle looks like a hammer but has 20 minutes left. Do you enter?', options: ['Yes, now', 'No, wait for it to close'], answer: 1, explain: 'A candle can change completely before it closes.' },
      { q: 'A green candle whose body covers the whole previous red body is…', options: ['Bullish engulfing', 'Shooting star', 'Doji'], answer: 0, explain: 'That is a bullish engulfing pattern.' },
    ],
    practice: 'Find the last engulfing candle on H1. Was it at a level? What happened next?',
    examples: 'signals',
  },
  {
    id: 16, module: 'Entries and exits', title: 'Stop loss with ATR', script: 'atr',
    simple: 'Put your stop where the idea is wrong, and never closer than 1.5 times the normal candle size.',
    goal: 'Place stops that survive normal noise.',
    chart: { interval: '1h', overlays: ['sr'] },
    body: `
      <p><b>ATR (Average True Range)</b> tells you how far gold normally moves in one candle. If H1 ATR is $12, a $5 stop sits inside normal noise and gets hit all the time.</p>
      <p>Our stop rule: <b>beyond the zone, and never closer than 1.5 × ATR</b>. Whichever is wider wins.</p>
      <p>Wider stop = smaller lot size. The money at risk stays the same. The examples compare a tight stop with our ATR stop on real bounces.</p>`,
    keyPoints: ['A T R is the normal size of one candle.', 'Stops go beyond the zone and at least one and a half A T R away.', 'A wider stop just means a smaller lot.'],
    formulas: ['True Range = max(High − Low, |High − prev Close|, |Low − prev Close|)', 'ATR(14) = average of last 14 True Ranges', 'Stop distance = max(1.5 × ATR, zone edge + 0.3 × ATR)'],
    quiz: [
      { q: 'H1 ATR is $10. Buy at 4300, zone bottom is 4292. Stop?', options: ['4292', '4285', '4289'], answer: 1, explain: '1.5 × 10 = $15 → 4285 is wider than the zone stop 4289, so it wins.' },
      { q: 'Your stop is wider than usual. What changes?', options: ['Risk more money', 'Use a smaller lot size'], answer: 1, explain: 'Keep the money at risk the same by reducing lots.' },
    ],
    practice: 'Read the current ATR on the dashboard. What would 1.5 × ATR cost with 0.01 lot?',
    examples: 'stops',
  },
  {
    id: 17, module: 'Entries and exits', title: 'Take profit and reward:risk',
    simple: 'Only take trades where you can win at least twice what you risk.',
    goal: 'Set targets from the chart and skip trades that do not pay enough.',
    chart: { interval: '1h', overlays: ['sr', 'plan'] },
    body: `
      <p><b>Target</b> = the next opposite level (resistance for a buy, support for a sell).</p>
      <p><b>Reward:risk (RR)</b> = target distance ÷ stop distance. We need at least <b>1:2</b>.</p>
      <p>Why? At 1:2 you only need to win <b>1 in 3 trades</b> to break even. At 1:1 you need to win half. Big RR is your edge.</p>
      <table class="kv" style="max-width:360px"><tr><td>RR</td><td>Win rate to break even</td></tr><tr><td>1:1</td><td>50%</td></tr><tr><td>1:2</td><td>33.3%</td></tr><tr><td>1:3</td><td>25%</td></tr></table>
      <p><b>Managing the trade:</b> when price reaches +1R (one times your risk), move the stop to entry (break-even). Then you cannot lose on that trade.</p>`,
    keyPoints: ['The target is the next level on the chart.', 'We need at least two to one.', 'At two to one you only need to win one trade in three to break even.'],
    formulas: ['RR = |Target − Entry| ÷ |Entry − Stop|', 'Break-even win rate = 1 ÷ (1 + RR)', 'Expectancy (R) = Win% × avg win R − Loss% × avg loss R'],
    quiz: [
      { q: 'Entry 4300, stop 4285, target 4330. RR?', options: ['1:1', '1:2', '1:3'], answer: 1, explain: '30 ÷ 15 = 2.' },
      { q: 'Next resistance gives only 1:1.3. What do you do?', options: ['Move the target further', 'Skip the trade', 'Use a bigger lot'], answer: 1, explain: 'Targets come from the chart. If it does not pay 1:2, skip it.' },
      { q: 'You win 40% of trades at 1:2. Expectancy per trade?', options: ['−0.2R', '+0.2R', '+0.8R'], answer: 1, explain: '0.4 × 2 − 0.6 × 1 = +0.2R per trade.' },
    ],
    practice: 'Use the risk calculator with today’s plan. What win rate do you need to break even?',
    examples: 'backtest',
  },

  // ───────────── Module 5: Money and mind ─────────────
  {
    id: 18, module: 'Money and mind', title: 'Position size: growing a small account safely', script: 'sizing',
    simple: 'Risk 1 percent per trade. Work out the lot size from the stop, never guess.',
    goal: 'Size every trade with the formula, and be honest about small accounts.',
    chart: { interval: '1h', overlays: ['plan'] },
    body: `
      <p><b>Rule: risk 1% of your account per trade</b> (2% maximum once you have 50+ journaled trades).</p>
      <p><b>Honest note about small accounts:</b> on $100, 1% is $1. With 0.01 lot a $1 risk needs a $1 stop, which is far too tight for gold. Your choices:</p>
      <ul>
        <li>Use a <b>cent account</b>, where sizes are 100× smaller, so the maths works.</li>
        <li>Practise on <b>demo</b> and in the journal until your results are positive, while you save more capital.</li>
        <li><b>Never</b> fix it by risking 15% per trade. Five losses in a row (normal) would cut the account in half.</li>
      </ul>
      <p>Growth comes from consistency and compounding: +2R a week at 1% is about 2% a week. Slow, but real.</p>`,
    keyPoints: ['Risk one percent per trade.', 'Lots equal risk money divided by stop distance times one hundred.', 'Small accounts should use a cent account or demo until the numbers fit.'],
    formulas: ['Risk ($) = Balance × Risk %', 'Lots = Risk ($) ÷ (Stop distance ($) × 100)', 'Always round lots DOWN'],
    quiz: [
      { q: '$2,000 account, 1% risk, $10 stop. Lot size?', options: ['0.02', '0.20', '0.01'], answer: 0, explain: '$20 ÷ (10 × 100) = 0.02 lots.' },
      { q: '$5,000 account, 1% risk, $20 stop. Lot size?', options: ['0.02', '0.25', '0.05'], answer: 0, explain: '$50 ÷ (20 × 100) = 0.025 → round down to 0.02.' },
    ],
    practice: 'Open the calculator. Enter your real balance and today’s ATR stop. Does 0.01 lot fit inside 1%?',
    examples: null,
  },
  {
    id: 19, module: 'Money and mind', title: 'Trading psychology and daily rules',
    simple: 'Your biggest enemy is not the market. It is fear, greed and revenge.',
    goal: 'Protect your account from yourself with simple, fixed rules.',
    chart: { interval: '1h', overlays: [] },
    body: `
      <p>Most losses come from breaking rules, not from bad strategies. The common traps:</p>
      <ul>
        <li><b>Revenge trading</b>: after a loss you jump straight back in to "win it back". Usually you lose again.</li>
        <li><b>FOMO</b> (fear of missing out): chasing a candle that already moved $20.</li>
        <li><b>Moving the stop</b> further away because "it will come back".</li>
        <li><b>Over-sizing</b> after a win because you feel confident.</li>
      </ul>
      <p><b>Daily rules (write them on paper next to your screen):</b></p>
      <ol>
        <li>Maximum <b>2 trades a day</b>.</li>
        <li>After <b>2 losses in a day, stop</b>. Come back tomorrow.</li>
        <li><b>Never move a stop further away.</b> Only towards profit.</li>
        <li><b>Journal every trade</b> before you place it, including how you feel.</li>
      </ol>
      <p>Losing streaks are normal. The backtest of our own strategy on past data shows its worst losing streak in the examples below.</p>`,
    keyPoints: ['Most losses come from breaking rules.', 'Maximum two trades a day, and stop after two losses.', 'Never move your stop further away.'],
    formulas: ['After N losses at 1% risk, account = (0.99)^N → 5 losses = −4.9%', 'At 10% risk: (0.90)^5 = −41%'],
    quiz: [
      { q: 'You just lost two trades today. A new setup appears. What do you do?', options: ['Take it to recover', 'Stop for today'], answer: 1, explain: 'Two losses in a day means you stop. Your judgement is affected.' },
      { q: 'Price is near your stop. You want to move it further away. Rule?', options: ['OK if you are sure', 'Never move a stop further away'], answer: 1, explain: 'Moving stops away turns small losses into big ones.' },
    ],
    practice: 'Write your 4 daily rules on paper. In the journal, record your emotion on every trade for one week.',
    examples: 'backtest',
  },

  // ───────────── Module 6: The strategy ─────────────
  {
    id: 20, module: 'The strategy', title: 'The Gold Trend Pullback checklist', script: 'checklist',
    simple: 'Seven questions. If all seven are yes, you may trade. If not, you wait.',
    goal: 'Run the same 7-step checklist every single time.',
    chart: { interval: '1h', overlays: ['sr', 'fib', 'pivots', 'plan', 'structure'] },
    body: `
      <ol class="checklist-steps">
        <li><b>Session</b>: London or New York (10:00 to 24:00 CAT), no big news in the next 30 minutes.</li>
        <li><b>Bias</b>: D1 and H4 trends agree. That is your only direction today.</li>
        <li><b>Structure</b>: H1 shows HH/HL for buys (LH/LL for sells).</li>
        <li><b>Zone</b>: price pulls back into a zone with 2+ confluences.</li>
        <li><b>Trigger</b>: an H1 entry candle closes in your direction from the zone.</li>
        <li><b>Stop and target</b>: stop beyond the zone and ≥ 1.5 × ATR, target the next level, RR ≥ 1:2.</li>
        <li><b>Size and journal</b>: risk 1%, round lots down, write it in the journal first.</li>
      </ol>
      <p>The dashboard runs this checklist on live data all day. Most of the time it says <b>NO TRADE</b>. That is the strategy protecting you.</p>`,
    keyPoints: ['Seven rules, every time.', 'If one rule fails, there is no trade.', 'Most of the time the answer is wait.'],
    formulas: ['Valid setup = all 7 checks pass'],
    quiz: [
      { q: 'Everything passes except RR, which is 1:1.4. What do you do?', options: ['Take it with a smaller lot', 'Skip it', 'Move the target'], answer: 1, explain: 'If the chart does not give 1:2, skip.' },
      { q: 'All rules pass at 08:00 CAT (Asian session). Trade?', options: ['Yes', 'No, the session rule fails'], answer: 1, explain: 'Rule 1 requires London or New York hours.' },
    ],
    practice: 'Run the checklist yourself on the dashboard right now, before reading the coach’s answer.',
    examples: 'backtest',
  },
  {
    id: 21, module: 'The strategy', title: 'Did it work? The strategy on past weeks',
    simple: 'We replay the last weeks of gold, candle by candle, and see every trade the rules would have taken.',
    goal: 'See real results of the exact rules, wins and losses, with no hindsight.',
    chart: { interval: '1h', overlays: [] },
    body: `
      <p>This lesson runs a <b>backtest</b>: the computer walks through past H1 candles one at a time, and at each candle uses <b>only the data that existed at that moment</b> to check the six market rules. When all pass, it "takes" the trade and records what happened.</p>
      <p>Read the results honestly:</p>
      <ul>
        <li>A few weeks is a <b>small sample</b>. Results swing a lot from month to month.</li>
        <li>It does not include spread, slippage or your emotions, which all reduce real results.</li>
        <li>A strict strategy takes <b>few trades</b>. That is normal and healthy.</li>
      </ul>
      <p>Use this to learn what a valid setup looks like, and to see that losses come in streaks. Then prove it yourself with 30+ demo trades in the journal.</p>`,
    keyPoints: ['The backtest only uses data that existed at the time.', 'A few weeks is a small sample, and results change month to month.', 'Prove it yourself with thirty demo trades before using real money.'],
    formulas: ['Win rate = wins ÷ trades', 'Total R = Σ R of each trade', 'Max drawdown = biggest fall from a peak, in R'],
    quiz: [
      { q: 'The backtest made +5R last month. Does that guarantee this month?', options: ['Yes', 'No'], answer: 1, explain: 'Past results never guarantee future ones.' },
      { q: 'Why test on demo after seeing a backtest?', options: ['To include your own decisions, spread and emotions', 'No need'], answer: 0, explain: 'Real execution is always worse than a clean backtest.' },
    ],
    practice: 'Open each trade in the list. For the losses, can you see anything you would do differently?',
    examples: 'backtest', backtest: true,
  },
  {
    id: 22, module: 'The strategy', title: 'Your daily routine and going live',
    simple: 'Same routine every day: 15 minutes of analysis, then wait for your setup, then journal.',
    goal: 'Turn the strategy into a habit, and know when you are ready for real money.',
    chart: { interval: '4h', overlays: ['sr', 'ema'] },
    body: `
      <p><b>Every trading day (Zambia time):</b></p>
      <ol>
        <li><b>09:30</b>: check today's news calendar (search "forex economic calendar"). Note any USD red-flag news times.</li>
        <li><b>09:45</b>: top-down: D1 → H4 trend. Write today's bias: buys only, sells only, or no trade.</li>
        <li><b>10:00</b>: mark the 2 or 3 key zones on H4/H1 with the drawing tools. Set price alerts on your broker app.</li>
        <li><b>10:00 to 21:00</b>: only look at the chart when an alert fires. Run the checklist. Most days: no trade.</li>
        <li><b>After each trade</b>: journal it with a screenshot and how you felt.</li>
        <li><b>Friday</b>: review the week's journal. What rule did you break? What worked?</li>
      </ol>
      <p><b>When are you ready for real money?</b> When you have <b>30+ demo trades</b> in the journal, followed the rules on at least 90% of them, and your expectancy is positive. Then start with a cent account or the smallest size, still risking 1%.</p>`,
    keyPoints: ['Same routine every day: news, bias, zones, alerts.', 'Only look at the chart when an alert fires.', 'Go live only after thirty demo trades with positive results.'],
    formulas: ['Ready = trades ≥ 30 AND rules followed ≥ 90% AND expectancy > 0'],
    quiz: [
      { q: 'You have 12 demo trades, +3R total. Ready for real money?', options: ['Yes', 'Not yet, get to 30+'], answer: 1, explain: '12 trades is too small a sample.' },
      { q: 'What is the first thing you check each morning?', options: ['The news calendar', 'Social media signals', 'Your balance'], answer: 0, explain: 'News times decide when you must stay out.' },
    ],
    practice: 'Tomorrow, follow the routine exactly and write today’s bias in the journal notes.',
    examples: null,
  },
  // ---------------- Module 7: NCI market structure, from your coach's course ----------------
  {
    id: 23, module: 'NCI market structure (your coach)', title: 'Candle types: Maru, Pinbar, Doji',
    simple: 'Every candle tells you how strong one side was. A Maru is strong and clear, a Pinbar is strong but undecided, a Doji is weak.',
    goal: 'Name any candle in two seconds using the NCI rules from your coach.',
    chart: { interval: '15min', overlays: ['nci'] },
    body: `
      <p>Your coach measures every candle with two numbers: the <b>total length</b> (high to low) and the <b>body</b> (open to close).</p>
      <table class="tbl"><tr><th>Type</th><th>Rule used here</th><th>Meaning</th><th>Chart mark</th></tr>
        <tr><td><b>Maru</b></td><td>Body ≥ 70% of the candle</td><td>Consistent power. One side controlled the whole candle.</td><td style="color:#26a69a">M (green)</td></tr>
        <tr><td><b>Special Maru</b></td><td>Body ≥ 50%, close in the last 10%, long tail on the other side</td><td>Super strong: it absorbed the other side and then ran.</td><td style="color:#26a69a">SM</td></tr>
        <tr><td><b>Pinbar</b></td><td>Body &lt; 50% and a big candle</td><td>Strong power but undecided. Ignore its colour.</td><td style="color:#5b9cff">P (blue)</td></tr>
        <tr><td><b>Doji</b></td><td>A small candle</td><td>Low power, indecision.</td><td style="color:#ef5350">D (red)</td></tr>
        <tr><td>Normal</td><td>Everything else</td><td>Ordinary. Not marked.</td><td>none</td></tr></table>
      <p><b>"Big" and "small"</b> are compared with the last 20 candles: a Pinbar must be at least as long as the typical (median) candle, a Doji is under half of it.</p>
      <p>Most important rule from the course: <b>do not read every candle.</b> Read candles at key zones only. Turn on <i>NCI candles &amp; structure</i> on the live chart to see the marks.</p>`,
    keyPoints: ['Maru means body at least seventy percent of the candle: strong and consistent.', 'Pinbar means a big candle with a small body: strong, but nobody won.', 'Doji means a small candle: weak. Only read candles at key zones.'],
    formulas: ['Body % = |close − open| ÷ (high − low) × 100', 'Maru: body % ≥ 70', 'Pinbar: body % < 50 and length ≥ median length of last 20 candles', 'Doji: length < ½ × median length'],
    quiz: [
      { q: 'A candle is $10 long with an $8 body. What is it?', options: ['Maru', 'Pinbar', 'Doji'], answer: 0, explain: '8 ÷ 10 = 80%, more than 70%, so it is a Maru.' },
      { q: 'A big candle with a $3 body out of $12. What do we do with its colour?', options: ['Trust the colour', 'Ignore the colour, it is a Pinbar'], answer: 1, explain: 'Body is 25%: a Pinbar. The course says ignore a Pinbar’s colour.' },
      { q: 'Should you study every candle on the chart?', options: ['Yes', 'No, only candles at key zones'], answer: 1, explain: 'Your coach: read candles at key zones to understand the market, not every candle.' },
    ],
    practice: 'Open the live chart on M15, turn on NCI candles, and name the last five marked candles before looking at the letters.',
    examples: 'ncicandles', script: 'nci',
  },
  {
    id: 24, module: 'NCI market structure (your coach)', title: 'Pulse, pullback, key level, recent high',
    simple: 'A trend moves in pulses and pullbacks. The key level (KL) protects the trend; the recent high or low is the next target.',
    goal: 'Mark the KL and the recent high/low on any chart and know when the trend changes.',
    chart: { interval: '1h', overlays: ['nci'] },
    body: `
      <p><b>Uptrend:</b> price makes a <b>pulse</b> up, then a <b>pullback</b> down, then a new pulse up that breaks the top.</p>
      <ul>
        <li><b>Recent high</b>: the top of the last pulse. A valid breakout above it continues the trend.</li>
        <li><b>Key level (KL)</b>: the bottom of the last valid pullback. It protects the uptrend.</li>
        <li>When price makes a <b>valid breakout of the recent high</b>, the KL moves up to the bottom of that pullback.</li>
        <li>When price makes a <b>valid breakout of the KL</b>, the trend changes to down. The old recent high becomes the new KL.</li>
      </ul>
      <p>A downtrend is the mirror: recent low, KL above at the top of the last pullback.</p>
      <p>On the chart, the orange line is the KL and the blue line is the recent high/low. <b>TREND ↑/↓</b> marks a trend change; <b>VB</b> marks a valid breakout.</p>`,
    keyPoints: ['The key level protects the trend. While price respects it, the trend stays the same.', 'A valid breakout of the recent high or low continues the trend and moves the key level.', 'A valid breakout of the key level changes the trend.'],
    formulas: ['Uptrend KL = low of the last valid pullback', 'Trend change = valid breakout of KL'],
    quiz: [
      { q: 'In an uptrend, where is the key level?', options: ['Top of the last pulse', 'Bottom of the last valid pullback'], answer: 1, explain: 'The KL is the bottom of the pullback that led to the last valid breakout.' },
      { q: 'Price closes below the KL with a valid pattern. What happens?', options: ['Nothing', 'The trend changes to down'], answer: 1, explain: 'A valid breakout of the KL changes the trend.' },
    ],
    practice: 'On H1, draw the KL and recent high/low yourself with the line tool, then turn on the NCI overlay and compare.',
    examples: 'ncitrend', script: 'nci',
  },
  {
    id: 25, module: 'NCI market structure (your coach)', title: 'Valid pullback and breakout: P1, P2, P3',
    simple: 'A move only counts when it shows one of three patterns: two Marus, a big Maru plus a small candle, or price action confirmation.',
    goal: 'Know when a pullback or breakout is valid, so you do not get tricked by weak moves.',
    chart: { interval: '15min', overlays: ['nci'] },
    body: `
      <p>Your coach's <b>pullback and breakout standard</b>. A move is valid if it has one of these:</p>
      <ol>
        <li><b>P1, two Maru:</b> two Marus in the same direction, the second closes beyond the first, and both are about the same size (within 70% of each other).</li>
        <li><b>P2, big Maru + small candle:</b> a Maru that is big compared with recent Marus, then a small candle (≤ 30% of the Maru) that stays on the Maru's side of its 50% level.</li>
        <li><b>P3, price action confirmation:</b> if a condition failed, wait up to 4 candles. If a normal or Maru candle closes beyond the pattern's highest high (lowest low), the move is valid.</li>
      </ol>
      <p><b>For a breakout</b> the pattern must cross the line (KL, recent high/low, or range edge), and more than 30% of the Maru body must be beyond the line. Otherwise it may be a <b>fake breakout</b>.</p>
      <p>On the chart, arrows labelled P1, P2, P3 show every valid pattern.</p>`,
    keyPoints: ['Pattern one: two Marus the same size, the second closing further.', 'Pattern two: a big Maru, then a small candle that holds above its middle.', 'Pattern three: price action confirmation within four candles.'],
    formulas: ['P1: |len2 − len1| small (shorter ≥ 70% of longer), close2 beyond close1', 'P2: small ≤ 0.3 × Maru, stays beyond Maru 50%', 'Breakout: > 30% of the Maru body beyond the line'],
    quiz: [
      { q: 'Maru of $12, then a candle of $2 that closes above the Maru’s middle. Which pattern?', options: ['P1', 'P2', 'Not valid'], answer: 1, explain: '$2 is under 30% of $12 and it holds above the 50% level: P2.' },
      { q: 'A Maru crosses the recent high but only 10% of its body is above it. Valid breakout?', options: ['Yes', 'No, wait, it could be fake'], answer: 1, explain: 'More than 30% of the body must be beyond the line.' },
    ],
    practice: 'Find three P1, P2 or P3 arrows on M15. For each, say out loud why it is valid.',
    examples: 'ncipatterns', script: 'nci',
  },
  {
    id: 26, module: 'NCI market structure (your coach)', title: 'Ranges, fake breakouts and gaps',
    simple: 'When closes stay inside one big candle, the market is in a range. Do not trade it; wait for a valid breakout.',
    goal: 'Recognise ranges and gaps and stay out of them.',
    chart: { interval: '15min', overlays: ['nci'] },
    body: `
      <p><b>Range:</b> after a big candle (Maru or Pinbar), the next candles keep closing inside it. Here: at least 3 candles. Types from the course: Maru range, Pinbar/Doji range, invalid pullback, fake breakout, low liquidity.</p>
      <ul>
        <li><b>Skip trading inside a range.</b> Wait for a valid breakout of its high or low.</li>
        <li>A pullback formed <b>after</b> a range makes the KL invalid. A pullback formed <b>before</b> a range only weakens it.</li>
        <li>A <b>fake breakout</b> pokes through a line without a valid pattern and then comes back. That is why we need P1/P2/P3.</li>
      </ul>
      <p><b>Gaps:</b> when a candle opens far from the last close (often Monday or after news). Treat the gap like a Maru, skip trading for a few candles, and if there are many gaps use the higher timeframe.</p>
      <p>On the chart, the purple box/lines mark the current range.</p>`,
    keyPoints: ['A range is when closes stay inside one big candle. Skip it.', 'Leaving a range without a valid pattern can be a fake breakout.', 'After a gap, wait a few candles before trading.'],
    formulas: ['Range: ≥ 3 closes inside a Maru/Pinbar anchor', 'Ends: valid breakout, or 3 closes outside'],
    quiz: [
      { q: 'Four candles all close inside a big Pinbar. What do you do?', options: ['Buy the next green candle', 'Skip: it is a range'], answer: 1, explain: 'That is a range. Wait for a valid breakout.' },
      { q: 'Monday opens $15 above Friday’s close. What now?', options: ['Trade immediately', 'Skip a few candles, treat the gap like a Maru'], answer: 1, explain: 'Course rule: skip trading around gaps.' },
    ],
    practice: 'Scroll back one week on M15 and count how many ranges the purple box marked. How many of them ended with a valid breakout?',
    examples: 'nciranges', script: 'nci',
  },
  {
    id: 27, module: 'NCI market structure (your coach)', title: 'Multi-timeframe: H1, M15, M5',
    simple: 'H1 gives the condition, M15 gives the zone and the entry, M5 checks the risky zone. All must agree.',
    goal: 'Use H1 and M15 together so you only trade in the direction of the bigger picture.',
    chart: { interval: '1h', overlays: ['nci'] },
    body: `
      <table class="tbl"><tr><th>Timeframe</th><th>Job</th></tr>
        <tr><td><b>H1</b></td><td>Market condition and risk. Bigger take-profit target.</td></tr>
        <tr><td><b>M15</b></td><td>Base: structure, zone, entry, stop loss and take profit.</td></tr>
        <tr><td><b>M5</b></td><td>Check the risky zone and trail the stop (advanced).</td></tr></table>
      <p><b>Market cycle:</b> before entering, ask <i>has the M15 cycle finished?</i> If the M15 trend has already run to the H1 target, wait for a new trend.</p>
      <p><b>Beginner rule from the course:</b> fixed take-profit at the recent high/low, and only take it if the reward is at least 2× the risk.</p>
      <p>On this website: when H1 and M15 trends disagree, the signal page says <b>NO TRADE</b>. The daily briefing shows both trends.</p>`,
    keyPoints: ['H1 decides the condition. M15 decides the entry.', 'If H1 and M15 disagree, no trade.', 'Beginner rule: take profit at the recent high or low, at least two to one.'],
    formulas: ['Trade only if H1 trend = M15 trend', 'TP = recent high/low; RR = |TP − entry| ÷ |entry − SL| ≥ 2'],
    quiz: [
      { q: 'H1 is down, M15 is up. Buy?', options: ['Yes', 'No trade'], answer: 1, explain: 'The timeframes disagree, so no trade.' },
      { q: 'Entry 4,100, stop 4,094, recent high 4,109. Take it?', options: ['Yes', 'No'], answer: 1, explain: 'Risk 6, reward 9: RR 1.5, under 2.' },
    ],
    practice: 'Each morning read the briefing’s NCI line: H1 trend, M15 trend, KL. Do they agree today?',
    examples: 'ncitrend',
  },
  {
    id: 28, module: 'NCI market structure (your coach)', title: 'The NCI routine and the KL + IMB starter strategy',
    simple: 'Follow the same steps every time: H1 structure, M15 cycle, trend, zone, momentum, confirmation, then entry, stop and target.',
    goal: 'Run your coach’s full routine on a live chart, and know how this website turns it into signals.',
    chart: { interval: '15min', overlays: ['nci'] },
    body: `
      <p><b>Your coach's SOP, in order:</b></p>
      <ol>
        <li>Analyse H1 market structure.</li>
        <li>Has the M15 cycle finished? If yes, wait for a new trend.</li>
        <li><b>Trend:</b> M15 trend agrees with H1.</li>
        <li><b>Zone:</b> price comes back to a key zone: KL, BRT (break and retest of the old recent high/low), or IMB (imbalance / fair value gap).</li>
        <li><b>Momentum:</b> no strong counter Maru hitting the zone.</li>
        <li><b>Confirmation:</b> a valid P1/P2/P3 pattern in the trend direction.</li>
        <li><b>Entry / SL / TP:</b> enter at the close, stop behind the zone, target the recent high/low, RR ≥ 2.</li>
        <li>Check the risky zone on M5 (not automated here yet).</li>
      </ol>
      <p><b>Starter strategy: KL + IMB.</b> Wait for price to return to the KL or an imbalance, then the confirmation pattern.</p>
      <p>On this website, choose <b>NCI (your coach)</b> in the Strategy Lab to make the live signals, the robot and the briefing use these rules. Your coach says M15 gives about one chance every 5 days at RR 3 or more: <b>few trades is normal</b>. Practise on demo first.</p>`,
    keyPoints: ['Same order every time: structure, cycle, trend, zone, momentum, confirmation, then the plan.', 'Zones: key level, break and retest, and imbalance.', 'Few trades is normal. Patience is part of the strategy.'],
    formulas: ['Signal = trend agree AND in zone AND momentum ok AND valid pattern AND RR ≥ 2 AND no range/gap AND session open'],
    quiz: [
      { q: 'Price is in the KL zone, trends agree, but no valid pattern yet. Enter?', options: ['Yes', 'No, wait for confirmation'], answer: 1, explain: 'Confirmation (P1/P2/P3) is required.' },
      { q: 'How often does the course say M15 gives a good RR-3 chance?', options: ['Many times a day', 'About once every 5 days'], answer: 1, explain: 'Few trades is normal with this method.' },
    ],
    practice: 'Set NCI as the strategy in the Lab, then follow the Signals page for one week on demo and journal every setup.',
    examples: 'ncisetups', script: 'nci',
  },
  // ---------------- Module 8: the rest of your coach's NCI course ----------------
  {
    id: 29, module: 'NCI advanced (your coach)', title: 'Market cycle: where a wave starts and ends',
    simple: 'Market structure tells you the trend. Market cycle tells you when a wave is likely to START and END, using the bigger timeframe’s zones.',
    goal: 'Before every trade, answer the SOP question: has the M15 cycle finished?',
    chart: { interval: '15min', overlays: ['nci'] },
    body: `
      <p>Your coach: <b>market structure</b> = understand the trend and find zones for entry, stop and target. <b>Market cycle</b> = know when a trend is started and finished.</p>
      <ul>
        <li>An M15 wave that runs <b>against</b> H1 is only an H1 pullback. It usually <b>ends</b> at an H1 zone: the <b>H1 key level</b>, an <b>H1 POI</b>, or the H1 recent high/low.</li>
        <li>When the M15 wave reaches that H1 zone, the <b>M15 cycle has finished</b>. Do not join the old wave. <b>Wait for a new M15 trend</b> in the H1 direction. That new trend is where the next cycle <b>starts</b>.</li>
        <li>An M15 wave <b>with</b> H1 is the H1 pulse itself: it is what makes the new H1 highs or lows.</li>
        <li>The cycle also helps with <b>bigger targets</b>: the H1 recent high/low is the natural end of an M15 wave with H1.</li>
      </ul>
      <p>On this website: the signal page shows <b>"Market cycle finished: wait for a new M15 trend"</b> when this happens, and the dashboard checklist has a <b>market cycle</b> line.</p>
      <p class="muted">The course’s cycle pictures were images; the rule above is our reading of them.</p>`,
    keyPoints: ['An M15 wave against H1 usually ends at the H1 key level or POI.', 'When it gets there, the M15 cycle is finished: wait for a new M15 trend.', 'The new trend in the H1 direction is where the next cycle starts.'],
    formulas: ['Cycle end (M15 against H1) = nearest H1 KL or H1 POI in front of price', 'Cycle finished = M15 recent high/low has reached that zone'],
    quiz: [
      { q: 'H1 is up. M15 is falling and just touched the H1 up key level. What now?', options: ['Sell, M15 is down', 'The M15 cycle is finished: wait for a new M15 up trend'], answer: 1, explain: 'The M15 down wave was an H1 pullback that reached its end zone.' },
      { q: 'Where does an M15 wave WITH the H1 trend usually aim?', options: ['The H1 recent high/low', 'The M15 key level'], answer: 0, explain: 'That is the bigger take-profit the course mentions.' },
    ],
    practice: 'Open M15 and H1 side by side. Mark the H1 key level, then watch when M15 waves reach it.',
    examples: 'ncicycle', script: 'nci',
  },
  {
    id: 30, module: 'NCI advanced (your coach)', title: 'The four entry zones: BRT, POI, CKL, UKL',
    simple: 'Your coach has four places to enter: break and retest, order block, key level with the trend, and key level against the bigger trend.',
    goal: 'Recognise each entry zone and know which one is safest for a beginner.',
    chart: { interval: '15min', overlays: ['nci'] },
    body: `
      <table class="tbl"><tr><th>Zone</th><th>What it is</th><th>How this website finds it</th></tr>
        <tr><td><b>BRT</b><br>break &amp; retest</td><td>Price broke the recent high with a valid pattern, then came back to test it from above.</td><td>The old recent high/low after every valid breakout (light-blue BRT line).</td></tr>
        <tr><td><b>POI</b><br>smart money</td><td>Point of interest: where big players placed orders before the move that broke structure.</td><td>The last opposite-colour candle before the impulse that made the valid breakout (yellow POI lines). Used up once price closes through it.</td></tr>
        <tr><td><b>CKL</b><br>key level + confluence</td><td>The M15 key level when M15 and H1 trends agree.</td><td>Orange KL line, only when H1 agrees.</td></tr>
        <tr><td><b>UKL</b><br>unconfluence</td><td>The M15 key level when M15 trades against H1. Riskier: the wave may end at the H1 zone.</td><td>Allowed only in the “NCI full toolkit” strategy, with the target capped at the H1 key level / POI. RR must still be at least 2.</td></tr></table>
      <p>Plus the starter zone <b>IMB</b> (imbalance) from lesson 28.</p>
      <p><b>For beginners:</b> start with <b>CKL and BRT</b> (the default NCI strategy). The Strategy Lab has <b>“NCI full toolkit”</b> with all zones so you can compare them on real data.</p>
      <p class="muted">The POI and UKL pages of the course were images. The detection rules above are sensible defaults, marked as assumptions.</p>`,
    keyPoints: ['B R T: retest of the old recent high or low after a valid breakout.', 'P O I: the last opposite candle before the move that broke structure.', 'C K L is the key level with the bigger trend. U K L is against it, with a smaller target.'],
    formulas: ['Up POI = last DOWN candle at/before the pullback low that led to the valid breakout', 'UKL target = min(M15 recent high, H1 key level / POI in front)'],
    quiz: [
      { q: 'M15 up, H1 up, price back at the M15 key level. Which zone?', options: ['CKL', 'UKL', 'POI'], answer: 0, explain: 'Key level with confluence (trends agree).' },
      { q: 'Why is UKL riskier?', options: ['It is against the bigger trend', 'It has no stop loss'], answer: 0, explain: 'The M15 wave may end at the H1 zone, so the target is smaller.' },
    ],
    practice: 'On the live M15 chart, find the BRT, POI and KL lines. Which one is closest to price right now?',
    examples: 'ncizones', script: 'nci',
  },
  {
    id: 31, module: 'NCI advanced (your coach)', title: 'Special cases and fake breakouts',
    simple: 'Some valid moves use three candles. And a breakout without a valid pattern is often fake.',
    goal: 'Spot the special 3-candle confirmations and avoid fake breakouts.',
    chart: { interval: '15min', overlays: ['nci'] },
    body: `
      <p><b>Special cases (price action confirmation in 3 candles):</b></p>
      <ol>
        <li><b>SC1</b>: two big Marus (each at least 50% of the biggest candle in the 5 candles to the left), then the <b>3rd candle closes beyond their highest high</b> (lowest low).</li>
        <li><b>SC2</b>: two normal candles (each at least 50% of the biggest of the last 5 Marus), then a big <b>Maru that closes beyond</b> the highest high of the first two.</li>
      </ol>
      <p><b>Fake breakout (FBO):</b> price closes beyond the recent high/low or the key level <b>without</b> a valid pattern, then closes back inside within 3 candles. The chart marks it with a red <b>FBO</b>. Failed breakouts often build a range (lesson 26).</p>
      <p>Breakout line can be any zone: key level, POI, recent high/low, range edge. The same standard applies to all of them.</p>
      <p class="muted">The special-case drawings were images; SC1/SC2 are our reading of the written conditions.</p>`,
    keyPoints: ['Special case one: two big Marus, then a close beyond both.', 'Special case two: two normal candles, then a big Maru closing beyond both.', 'No valid pattern means the breakout may be fake. Wait.'],
    formulas: ['Big enough = length ≥ 50% of the biggest candle in the 5 to the left', 'FBO = close beyond line without pattern, back inside within 3 candles'],
    quiz: [
      { q: 'Price closes above the recent high with a small normal candle, then drops back inside 2 candles later. What was it?', options: ['Valid breakout', 'Fake breakout'], answer: 1, explain: 'No valid pattern and back inside: FBO.' },
      { q: 'Two normal candles, then a big Maru closing above both. Valid?', options: ['Yes, special case SC2', 'No'], answer: 0, explain: 'If the sizes pass, this is the second special case.' },
    ],
    practice: 'Find one red FBO mark on M15 and explain why it failed.',
    examples: 'ncifake', script: 'nci',
  },
  {
    id: 32, module: 'NCI advanced (your coach)', title: 'Ranges: before vs after a pullback, low liquidity',
    simple: 'A pullback that forms after a range cannot make a key level. Tiny Doji ranges break easily, so focus on ranges made by big candles.',
    goal: 'Know when a key level is valid, weaker, or invalid because of a range.',
    chart: { interval: '15min', overlays: ['nci'] },
    body: `
      <p><b>Range before vs after a valid pullback</b> (course rule):</p>
      <ul>
        <li>Valid pullback formed <b>after</b> a range → the pullback <b>cannot</b> define a valid key level. The old KL stays.</li>
        <li>Valid pullback formed <b>before</b> a range → it still defines the key level, but the KL is <b>weaker</b>.</li>
      </ul>
      <p><b>The four range types</b> your coach focuses on: range by <b>Maru</b>, by big <b>Pinbar</b>, by <b>invalid pullback</b> (pullback failed even with price action), and by <b>fake breakout</b>.</p>
      <p><b>Low-liquidity range:</b> a sideways area of small Dojis. It breaks easily. Do not treat it like a real range; focus on the big Maru/Pinbar that made the range.</p>
      <p>Always: <b>skip trading a range and wait for a valid breakout.</b></p>`,
    keyPoints: ['A pullback after a range does not move the key level.', 'A pullback before a range still counts, but the key level is weaker.', 'Small Doji ranges break easily. Focus on big-candle ranges.'],
    formulas: ['Low-liquidity range = 4+ Dojis in a row'],
    quiz: [
      { q: 'A valid pullback formed right after a range, then price broke the recent high. Does the KL move to that pullback?', options: ['Yes', 'No, the KL stays'], answer: 1, explain: 'A pullback after a range cannot define a valid KL.' },
      { q: 'Four tiny Dojis make a sideways box. Important range?', options: ['Yes, big range', 'No, low liquidity: it breaks easily'], answer: 1, explain: 'Focus on ranges made by big Marus/Pinbars.' },
    ],
    practice: 'Scroll back on M15 and find a pullback that formed after a range. Did the KL line move?',
    examples: 'ncirangerules', script: 'nci',
  },
  {
    id: 33, module: 'NCI advanced (your coach)', title: 'Choose your base timeframe (psychology quiz)',
    simple: 'Your base timeframe should fit your personality and life. Answer three honest questions and the quiz tells you where to start.',
    goal: 'Pick a base timeframe you can actually stick to.',
    chart: { interval: '1h', overlays: ['nci'] },
    body: `
      <div id="tfQuiz" class="tfq">
        <p><b>1. Reaction to risk.</b> You planned the trade, but the market suddenly goes against you and the loss is bigger than expected. What do you do?</p>
        <label><input type="radio" name="q1" value="A"> A. Stay calm and stick to my discipline, cutting the loss as planned.</label>
        <label><input type="radio" name="q1" value="B"> B. Hesitate, hoping the market will reverse and recover the loss.</label>
        <label><input type="radio" name="q1" value="C"> C. Panic and close the trade quickly to avoid further losses.</label>
        <p><b>2. Emotional management.</b> After several losing trades in a row, which emotion do you feel most?</p>
        <label><input type="radio" name="q2" value="A"> A. Confidence that it is temporary, and I stick to my strategy.</label>
        <label><input type="radio" name="q2" value="B"> B. Anxiety or fear of more losses.</label>
        <label><input type="radio" name="q2" value="C"> C. Anger or frustration; I want to “revenge trade” right away.</label>
        <p><b>3. Dealing with failure.</b> After a big loss, what do you do the next day?</p>
        <label><input type="radio" name="q3" value="A"> A. Review my journal to find mistakes and adjust my plan.</label>
        <label><input type="radio" name="q3" value="B"> B. Take a break until my mindset is stable.</label>
        <label><input type="radio" name="q3" value="C"> C. Trade immediately to win the money back.</label>
        <button class="btn" id="tfqGo" style="margin-top:10px">Show my timeframe</button>
        <div id="tfqOut" style="margin-top:10px"></div>
      </div>
      <h3>What your coach says about timeframes</h3>
      <table class="tbl"><tr><th>Base TF</th><th>Chances (RR ≥ 3, full NCI system)</th><th>Course estimate</th></tr>
        <tr><td>M1 / M5</td><td>M5 about 3 a day, M1 about 10</td><td>You must watch charts all day under high pressure</td></tr>
        <tr><td><b>M15</b></td><td>About 1 every 5 days</td><td>~12R a month</td></tr>
        <tr><td>H1</td><td>About 1 every 7–8 trading days</td><td>~9R a month</td></tr>
        <tr><td>H4</td><td>About 1 every 20 days</td><td>~3R a month</td></tr></table>
      <p>Your coach tested all of them and trades <b>M15</b>: “the best to balance psychology”. These R figures are the coach’s, not tested here; nothing is guaranteed.</p>
      <script src="/js/nci-widgets.js"></script>`,
    keyPoints: ['Pick the timeframe that fits your personality, not the fastest one.', 'All A: any timeframe. All B: M15 and higher. All C: H4 and higher.', 'Your coach trades M15: about one good chance every five days.'],
    formulas: ['1-A 2-A 3-A → any timeframe', '1-B 2-B 3-B → M15 and higher', '1-C 2-C 3-C → H4 and higher'],
    quiz: [
      { q: 'After two losses you want to revenge trade immediately. Which answer is that?', options: ['A', 'B', 'C'], answer: 2, explain: 'That is answer C in question 2: start on a higher timeframe.' },
      { q: 'Which timeframe does your coach use as the base?', options: ['M1', 'M15', 'Daily'], answer: 1, explain: 'M15: the best balance of chances and psychology.' },
    ],
    practice: 'Do the quiz honestly. If you got mostly C, switch the Lab to the H1 version for now.',
    examples: null,
  },
  {
    id: 34, module: 'NCI advanced (your coach)', title: 'TF/2: the art of multiple timeframes (advanced)',
    simple: 'When an H1 pullback or breakout looks invalid, check the timeframe at half the size (M30). If it is valid there, it is valid on H1 too. Advanced only.',
    goal: 'Know what TF/2 is, and why your coach says beginners should not use it yet.',
    chart: { interval: '1h', overlays: ['nci'] },
    body: `
      <p><b>T standard</b> (what you have learned): judge every pullback and breakout on your own timeframe.</p>
      <p><b>TF/2 standard</b>: if H1 shows an invalid pullback/breakout, open the chart at half the timeframe (<b>M30</b>). If M30 shows a valid case, the H1 move is valid too. Pairs: H1→M30, M15→M7.5, M5→M2.5.</p>
      <table class="tbl"><tr><th></th><th>T standard</th><th>TF/2 standard</th></tr>
        <tr><td>Chances</td><td>Fewer, steadier</td><td>More chances, more profit, higher risk</td></tr>
        <tr><td>Course estimate</td><td>~8R a month</td><td>~10R a month</td></tr>
        <tr><td>Difficulty</td><td>Very easy to master</td><td>Harder; explains all cases on charts</td></tr>
        <tr><td>Who</td><td>All traders</td><td>Not for traders with less than 2 years on the NCI system</td></tr></table>
      <p><b>This website uses the T standard only.</b> TF/2 is here for reference, exactly as your coach labels it.</p>`,
    keyPoints: ['T F over two: if H1 looks invalid, check M30. Valid there means valid on H1.', 'More chances, but harder and riskier.', 'Your coach says: not for new traders. Use the T standard.'],
    formulas: ['TF/2 of H1 = M30; of M15 = M7.5; of M5 = M2.5'],
    quiz: [
      { q: 'You have traded NCI for 3 months. Should you use TF/2?', options: ['Yes', 'Not yet: it is for 2+ years of experience'], answer: 1, explain: 'Stick with the T standard.' },
    ],
    practice: 'Nothing to practise yet: master the T standard first.',
    examples: null,
  },
  {
    id: 35, module: 'NCI advanced (your coach)', title: 'Your SOP and the PDCA cycle (interactive)',
    simple: 'An SOP is your fixed step-by-step routine from a clean chart to a trading plan. PDCA (Plan, Do, Check, Act) is how you improve it over time.',
    goal: 'Run the SOP as a checklist on every setup, and update it every week with PDCA.',
    chart: { interval: '15min', overlays: ['nci'] },
    body: `
      <p><b>Tick each step on the live chart. If any step says no, there is no trade.</b></p>
      <div id="sop" class="sop">
        ${[
          ['h1', 'Analyse H1 market structure: trend, key level, recent high/low.'],
          ['cycle', 'Has the M15 market cycle finished? If YES, stop: wait for a new M15 trend.'],
          ['trend', 'Trend: M15 trend agrees with H1 (or you are deliberately trading UKL).'],
          ['zone', 'Zone: price is at BRT, POI, CKL/UKL or IMB.'],
          ['momentum', 'Momentum: no strong Maru smashing through the zone.'],
          ['confirm', 'Confirmation: a valid P1, P2, P3 or special case in the trend direction.'],
          ['plan', 'Entry, SL, TP: stop behind the zone, TP at the recent high/low, RR ≥ 2.'],
          ['m5', 'Check the risky zone on M5 (is price walking into a wall?).'],
          ['risk', 'Control risk: 1% of the account (or your mode’s limit). Write it in the journal.'],
        ].map(([k, t], i) => `<label class="sopstep"><input type="checkbox" data-k="${k}"> <b>${i + 1}.</b> ${t}</label>`).join('')}
        <div id="sopOut" class="verdict no" style="margin-top:10px">0 / 9: no trade</div>
        <button class="btn ghost sm" id="sopReset" style="margin-top:6px">Clear</button>
      </div>
      <h3>PDCA: improve your SOP every week</h3>
      <div class="pdca">
        <label>Plan: what will I trade this week, and which rules?<textarea data-p="plan" rows="2"></textarea></label>
        <label>Do: what did I actually do? (link journal trades)<textarea data-p="do" rows="2"></textarea></label>
        <label>Check: which rule did I break? What worked?<textarea data-p="check" rows="2"></textarea></label>
        <label>Act: what changes in my SOP next week?<textarea data-p="act" rows="2"></textarea></label>
        <p class="muted" style="font-size:13px">Saved on this device automatically.</p>
      </div>
      <p>The website’s signals run the same SOP automatically, except the M5 risky-zone check, which you do by eye. “Trading is a marathon, not a sprint.”</p>
      <script src="/js/nci-widgets.js"></script>`,
    keyPoints: ['S O P: the same steps from a clean chart to a plan, every time.', 'If any step is a no, there is no trade.', 'P D C A: plan, do, check, act. Update your S O P every week.'],
    formulas: ['SOP: H1 MS → cycle finished? → Trend → Zone → Momentum → Confirmation → Entry/SL/TP → M5 risk → control risk', 'PDCA: Plan → Do → Check → Act (update SOP)'],
    quiz: [
      { q: 'The M15 cycle has finished. Next step?', options: ['Look for the zone', 'Wait for a new M15 trend'], answer: 1, explain: 'That is the SOP’s first gate.' },
      { q: 'In PDCA, when do you change your SOP?', options: ['After every losing trade', 'In the Act step, after checking a week of results'], answer: 1, explain: 'Change rules from evidence, not emotion.' },
    ],
    practice: 'Run the SOP checklist on the live chart once a day this week. Fill in PDCA on Friday.',
    examples: 'ncisetups', script: 'nci',
  },
  {
    id: 36, module: 'NCI advanced (your coach)', title: 'Assignments: 20 cases on real gold charts',
    simple: 'Like your coach’s 20 cases: name candles, find the key level, and judge pullbacks and breakouts as valid or invalid on real past gold charts. You get a score.',
    goal: 'Score at least 16 out of 20 before trading NCI with real money.',
    chart: { interval: '15min', overlays: ['nci'] },
    body: `
      <p>Each case shows a real past gold chart (M15 or H1) with one thing marked. You answer; the website checks you with the NCI rules and explains.</p>
      <ul><li><b>Candle cases</b>: Maru, Pinbar, Doji or Normal?</li><li><b>Key level cases</b>: which line is the key level, A, B or C?</li><li><b>Pullback / breakout cases</b>: valid or invalid?</li><li><b>Trend cases</b>: what is the trend now?</li></ul>
      <p><a class="btn" href="/nci-cases">Start the 20 cases →</a></p>
      <p class="muted">Your coach’s own 19th and 20th cases used Nasdaq and Bank of America charts. Here every case is gold, since that is what you trade.</p>`,
    keyPoints: ['Twenty real cases: candles, key levels, valid and invalid moves.', 'Aim for sixteen out of twenty or better.', 'Redo the cases each week: they change with new history.'],
    formulas: ['Pass mark: 16 / 20 (80%)'],
    quiz: [
      { q: 'You scored 12/20. Ready for real money?', options: ['Yes', 'No: review lessons 23–32 and try again'], answer: 1, explain: 'Get to 16/20 first.' },
    ],
    practice: 'Do the 20 cases now, then again next week.',
    examples: null,
  },
  {
    id: 37, module: 'BraveFx Academy', title: 'Market analysis and market structure',
    simple: 'There are three ways to read a market: the chart (technical), the news (fundamental) and the crowd’s mood (sentiment). The chart matters most, because it already shows the other two. On the chart, market structure tells you the direction.',
    goal: 'Name the market structure on H4 and H1 and say which trades you are allowed to look for.',
    chart: { interval: '4h', overlays: ['structure', 'ema', 'bfx'] },
    body: `
      <h3>Three types of analysis</h3>
      <ul><li><b>Technical</b>: price, lines, levels, patterns. The most important one for a day trader: “It’s all in the charts.”</li>
      <li><b>Fundamental</b>: interest rates, inflation, wars, big news. For gold, a strong US dollar (rate hikes, good US data) usually pushes gold <b>down</b>, a weak dollar pushes it <b>up</b>.</li>
      <li><b>Sentiment</b>: how other traders feel. It changes often.</li></ul>
      <p>Best results come when all three point the same way, but you can trade on technicals alone if you understand price action.</p>
      <h3>Market structure</h3>
      <ul><li><b>Bullish</b>: higher highs (HH) and higher lows (HL). Only look for <b>buys</b>.</li>
      <li><b>Bearish</b>: lower highs (LH) and lower lows (LL). Only look for <b>sells</b>.</li>
      <li><b>Ranging</b>: price bounces between support and resistance. A battle between buyers and sellers until one side breaks out.</li></ul>
      <p>Price moves in <b>waves</b>, never in a straight line. Read charts left to right and watch the major swing points. If a chart confuses you, stay out.</p>
      <h3>Multiple time frames</h3>
      <p>Look top-down: <b>D1 → H4 → H1</b>, then open trades on H1 (or M15 for the aggressive version). The website does this for you: the BraveFx strategies take the direction from the H4 structure (HH+HL or LH+LL) and the H4 50 EMA, and only enter on H1 when H1 is not against it.</p>`,
    keyPoints: ['Technical analysis is the most important; it already shows news and mood.', 'H H and H L means buys only. L H and L L means sells only.', 'Analyse D 1, then H 4, then H 1, and trade on H 1.', 'If the chart confuses you, stay out.'],
    formulas: ['Bullish = HH + HL · Bearish = LH + LL · Range = neither', 'BraveFx trend filter: H4 structure + H4 close vs 50 EMA'],
    quiz: [
      { q: 'H4 makes LH and LL. What do you look for on H1?', options: ['Buys', 'Sells', 'Both'], answer: 1, explain: 'Trade with the structure.' },
      { q: 'Good US jobs data and a stronger dollar usually do what to gold?', options: ['Push it up', 'Push it down'], answer: 1, explain: 'Gold is priced in dollars: a stronger dollar usually weighs on it.' },
    ],
    practice: 'Tick “BraveFx lines & patterns” on the Live chart. Write down the H4 and H1 structure every morning this week.',
    examples: null,
  },
  {
    id: 38, module: 'BraveFx Academy', title: 'Trend lines and channels',
    simple: 'A trend line joins the higher lows in an uptrend (or the lower highs in a downtrend). When price comes back to it, it often bounces, and that is where you buy (or sell). Add a parallel line through the highs and you have a channel.',
    goal: 'Draw a valid trend line and channel, and know where the entry, stop and target go.',
    chart: { interval: '1h', overlays: ['bfx'] },
    body: `
      <h3>Drawing trend lines</h3>
      <ul><li>Zoom out first: see the big picture and where the trend started.</li>
      <li>Connect at least <b>two major swing points</b> (higher lows in an uptrend, lower highs in a downtrend). Adjust it to get as many touches as possible.</li>
      <li>You need <b>2 to 3 bounces</b> to confirm a trend line. The more rejections, the stronger it is.</li>
      <li>A trend line is a <b>zone (area of value)</b>, not a thin line.</li></ul>
      <h3>Trading the bounce</h3>
      <p>Uptrend: wait for price to come back to the line zone, then a <b>bullish reversal candle</b> (hammer, engulfing...). Buy at the close. Stop below the line zone. Target the last swing high or the next resistance.</p>
      <h3>Channels</h3>
      <ul><li><b>Ascending</b>: higher highs on the top line, higher lows on the bottom line. Only go long at channel support.</li>
      <li><b>Descending</b>: only go short at channel resistance.</li>
      <li><b>Sideways</b>: buy support, sell resistance.</li>
      <li>Stop below channel support for buys (above resistance for sells). Take profit near the other side.</li>
      <li>Never force a channel. Every channel breaks eventually.</li></ul>
      <p>In the app: <b>BraveFx trend-line bounce</b> and <b>BraveFx channel trading</b> in the Strategy Lab. The website finds the lines itself (2+ swing points, never closed through, most touches) and draws them on the Live chart and on your MT5 chart (robot v1.3).</p>`,
    keyPoints: ['Two swing points make a line; three touches confirm it.', 'Treat the line as a zone.', 'Buy at an up trend line only with a bullish reversal candle.', 'In a channel, the stop goes beyond the channel and the target is the other side.'],
    formulas: ['Line value now = price at point A + slope × candles since A', 'Channel width = biggest distance of a high above the line', 'Stop = beyond the line zone (0.35 ATR) + a small buffer'],
    quiz: [
      { q: 'How many bounces confirm a trend line?', options: ['1', '2 to 3', '10'], answer: 1, explain: 'At least 2 to 3 bounces.' },
      { q: 'Ascending channel. Where do you buy?', options: ['At channel resistance', 'At channel support with a bullish candle'], answer: 1, explain: 'Long only from support.' },
    ],
    practice: 'On the Live chart (H1), find the auto trend line. Check: how many touches? Where would the stop go?',
    examples: null,
  },
  {
    id: 39, module: 'BraveFx Academy', title: 'Support, resistance and breakouts: aggressive vs conservative',
    simple: 'Support is where buyers stepped in before; resistance is where sellers did. They are zones, not lines. When one breaks, it often flips: old resistance becomes new support. Aggressive traders jump in on the break; conservative traders wait for a retest and a candle.',
    goal: 'Mark valid S/R zones and choose between a breakout entry and a break-and-retest entry.',
    chart: { interval: '1h', overlays: ['bfx', 'sr'] },
    body: `
      <h3>Valid support and resistance</h3>
      <ul><li>Support = demand (buyers), resistance = supply (sellers).</li>
      <li>A level needs <b>3 tops</b> (resistance) or <b>3 bottoms</b> (support) to be valid. Higher time frames give stronger levels.</li>
      <li>In an uptrend supports tend to hold and resistances tend to break; in a downtrend the opposite.</li>
      <li>Only trade a level after confirmation: a breakout or a reversal candle.</li></ul>
      <h3>Two kinds of trader</h3>
      <table class="trades"><tr><th></th><th>Aggressive</th><th>Conservative</th></tr>
      <tr><td>Entry</td><td>Immediately on the breakout close</td><td>Breakout → retest of the level → reversal candle</td></tr>
      <tr><td>Good</td><td>More trades, best price on real breakouts</td><td>Avoids most fake-outs, steadier long term</td></tr>
      <tr><td>Bad</td><td>Falls for fake-outs</td><td>Misses moves that never retest</td></tr></table>
      <p>In the app: <b>BraveFx S/R break &amp; retest</b> is the conservative trader (3+ touch levels, H1). <b>BraveFx aggressive trader</b> enters on the first strong close through the level (M15 entries, H1 trend, fixed 1.5R) and should be paired with Aggressive mode. Compare both in the Strategy Lab.</p>`,
    keyPoints: ['Support and resistance are zones with at least three touches.', 'A broken resistance often becomes support.', 'Aggressive traders enter on the break; conservative traders wait for the retest and a candle.', 'Conservative trading avoids most fake-outs.'],
    formulas: ['Valid level: 3+ swing points within 0.6 ATR', 'Breakout: close beyond the zone (0.3 ATR) with a strong body'],
    quiz: [
      { q: 'Price closes above resistance in an uptrend. The conservative trader...', options: ['Buys now', 'Waits for the retest and a bullish candle'], answer: 1, explain: 'Patience avoids fake-outs.' },
      { q: 'How many tops make a valid resistance in the course?', options: ['1', '3'], answer: 1, explain: 'At least 3.' },
    ],
    practice: 'Find one breakout this week. Write down where the aggressive and the conservative entries were, and which one worked.',
    examples: null,
  },
  {
    id: 40, module: 'BraveFx Academy', title: 'Chart patterns: flags, triangles, wedges, rectangles',
    simple: 'After a strong move, price often rests in a small shape before carrying on. Flags, pennants, triangles, wedges and rectangles are those resting shapes. Enter only when price clearly breaks out of the shape in the trend direction.',
    goal: 'Recognise the continuation patterns and wait for the breakout close.',
    chart: { interval: '1h', overlays: ['bfx'] },
    body: `
      <h3>Continuation patterns (the trend carries on)</h3>
      <ul><li><b>Bull / bear flag</b>: a strong move (the flag pole), then a small channel against it. Buy (sell) only on a clear breakout from the flag.</li>
      <li><b>Pennant / symmetrical triangle</b>: lower highs + higher lows. No direction until it breaks.</li>
      <li><b>Ascending triangle</b> (flat top, rising lows): usually bullish. <b>Descending triangle</b> (flat bottom, falling highs): usually bearish. Any triangle can break either way, so wait.</li>
      <li><b>Falling wedge</b>: usually bullish (continuation in an uptrend, reversal in a downtrend). <b>Rising wedge</b>: usually bearish.</li>
      <li><b>Rectangle</b>: price between flat support and resistance during a trend; the trend usually continues.</li></ul>
      <h3>Reversal patterns</h3>
      <p>Head &amp; shoulders, inverse head &amp; shoulders, double top, double bottom. These turn the trend. The website teaches them but does not auto-trade them, because the BraveFx strategies only trade with the trend.</p>
      <h3>How the app trades patterns</h3>
      <p><b>BraveFx chart patterns</b>: needs a flag pole of at least 2.5 ATR, a consolidation of 8–30 candles that keeps most of the move, and a strong candle closing outside the pattern in the trend direction. Stop beyond the pattern; target = the flag pole projected from the breakout (RR at least 1.5). You see the pattern names as blue arrows on the Live chart and as boxes on MT5.</p>`,
    keyPoints: ['Flags, pennants, triangles, wedges and rectangles are mostly continuation patterns.', 'Always wait for a clear breakout close.', 'Any triangle can break either way.', 'Target: the flag pole projected from the breakout.'],
    formulas: ['Target ≈ breakout price ± flag pole height', 'Pole ≥ 2.5 ATR · pattern height ≤ 75% of pole'],
    quiz: [
      { q: 'An ascending triangle in an uptrend. When do you buy?', options: ['Inside the triangle', 'After a clear close above the flat top'], answer: 1, explain: 'Wait for the breakout.' },
      { q: 'Which is usually bullish?', options: ['Rising wedge', 'Falling wedge'], answer: 1, explain: 'Falling wedges usually break up.' },
    ],
    practice: 'Find one flag or triangle on H1 this week. Mark the pole, the pattern and the projected target.',
    examples: null,
  },
  {
    id: 41, module: 'BraveFx Academy', title: 'Japanese candlestick reversal patterns',
    simple: 'Some candles show that the other side has taken control. At a trend line or support, a hammer or bullish engulfing says buyers are back. At resistance, a shooting star or bearish engulfing says sellers are back.',
    goal: 'Recognise the 12 reversal candles from the course and use them only at a zone.',
    chart: { interval: '1h', overlays: ['bfx'] },
    body: `
      <h3>Bullish reversal (buy signals at support)</h3>
      <ul><li><b>Hammer</b>: small body at the top, long lower wick (at least 2× the body).</li>
      <li><b>Inverted hammer</b>: small body at the bottom, long upper wick, after a red candle.</li>
      <li><b>Bullish engulfing</b>: a green body that swallows the previous red body.</li>
      <li><b>Tweezer bottoms</b>: a red then a green candle with the same low.</li>
      <li><b>Three white soldiers</b>: three strong green candles, each closing higher.</li>
      <li><b>Three inside up</b>: big red, small green inside it, then green closing above the big red’s open.</li></ul>
      <h3>Bearish reversal (sell signals at resistance)</h3>
      <ul><li><b>Shooting star</b> and <b>hanging man</b>, <b>bearish engulfing</b>, <b>tweezer tops</b>, <b>three black crows</b>, <b>three inside down</b>: the mirror images.</li></ul>
      <p>A candle alone is not a trade. It must appear <b>at</b> a trend line, channel line or retested level, in the trend direction. That is the “3 reasons” rule: trend + zone + candle.</p>
      <p>The website names these candles on the Live chart (gold dots) and on MT5 when a BraveFx strategy is active.</p>`,
    keyPoints: ['A hammer has a lower wick at least twice its body.', 'Engulfing means the new body swallows the old one.', 'Only use a reversal candle at a zone and with the trend.'],
    formulas: ['Hammer: lower wick ≥ 2 × body, small upper wick', 'Engulfing: body covers the previous body'],
    quiz: [
      { q: 'A hammer appears in the middle of nowhere in a downtrend. Trade it?', options: ['Yes', 'No: it is not at a zone and it is against the trend'], answer: 1, explain: 'Candle + zone + trend.' },
      { q: 'Which is bearish?', options: ['Three white soldiers', 'Three black crows'], answer: 1, explain: 'Three strong red candles.' },
    ],
    practice: 'Each day, find one bullish and one bearish reversal candle on H1, and check whether it was at a zone.',
    examples: null,
  },
  {
    id: 42, module: 'BraveFx Academy', title: 'Fundamentals and the news calendar',
    simple: 'Big news (interest rates, inflation, jobs) can move gold fast. Use the economic calendar to know when it comes. News is not a buy button: use it to avoid bad moments or to confirm a breakout your chart already shows.',
    goal: 'Read the calendar (previous, forecast, actual) and know how the app protects you around news.',
    chart: { interval: '1h', overlays: ['bfx'] },
    body: `
      <h3>The economic calendar</h3>
      <ul><li>Three bull heads (or “high impact”) = the most important events.</li>
      <li><b>Previous</b> = last result, <b>Forecast</b> = what the market expects, <b>Actual</b> = what came out.</li>
      <li>Positive / negative depends on the event: read the description. Equal to forecast = neutral.</li></ul>
      <h3>Gold and US news</h3>
      <p>Gold is priced in US dollars. Positive US news (higher rates, strong jobs, hot inflation that means more hikes) often makes the dollar stronger and gold weaker. Negative US news often helps gold. This is a tendency, not a rule.</p>
      <h3>How the course uses news</h3>
      <ul><li>No fundamentals without technicals: never click buy just because news is good.</li>
      <li>News can trigger a breakout from a level or pattern you already marked (e.g. price sitting on the support of a descending triangle).</li>
      <li>Rising volume after news helps a breakout keep going. Most news effects are temporary.</li></ul>
      <h3>In the app</h3>
      <p>The website reads the Forex Factory calendar and blocks new signals 30 minutes before and after high-impact USD news (the “No high-impact USD news” check on Live signals). The robot also checks the MT5 calendar. The daily briefing lists today’s USD events. Past news is not available for the Strategy Lab, so backtests cannot include it.</p>`,
    keyPoints: ['High-impact US news can move gold fast.', 'Good US news often means a weaker gold price, but not always.', 'News only confirms what the chart already shows.', 'The app blocks signals around high-impact US news.'],
    formulas: ['Surprise = Actual − Forecast', 'News window in the app: 30 minutes before and after'],
    quiz: [
      { q: 'US rate hike, stronger dollar. Usual effect on gold?', options: ['Up', 'Down'], answer: 1, explain: 'Usually down, but trade the chart.' },
      { q: 'Good news came out. You have no level or pattern. Trade?', options: ['Yes, buy', 'No: no technical reason'], answer: 1, explain: 'No fundamentals without technicals.' },
    ],
    practice: 'Every Monday, read this week’s high-impact USD events on the Daily briefing page and mark them in your plan.',
    examples: null,
  },
  {
    id: 43, module: 'BraveFx Academy', title: 'Trading plan, discipline and risk per trade',
    simple: 'A trading plan is your written rules: goals, strategy, risk, mental state, when to stop, and at least three reasons per trade. Discipline is following it, especially after a loss.',
    goal: 'Write your own BraveFx trading plan and size every trade from your risk, not your feelings.',
    chart: { interval: '1h', overlays: ['bfx'] },
    body: `
      <h3>Six parts of a trading plan</h3>
      <ol><li><b>Goals</b>: realistic, e.g. “follow my rules on 20 demo trades”.</li>
      <li><b>Approach</b>: one strategy you fully understand (pick one BraveFx version in the Lab).</li>
      <li><b>Risk</b>: never more than you can afford. The course suggests 1% (and shows 2.5% as an example for $1,000+ accounts).</li>
      <li><b>Mental preparation</b>: only trade when you are calm.</li>
      <li><b>Know your limit</b>: stop after a losing streak (the course says e.g. 4 in a row; the app stops you after 2 losses a day).</li>
      <li><b>Confirmations</b>: at least <b>3 reasons</b> per trade. In BraveFx strategies: trend + line/level/pattern + candle.</li></ol>
      <h3>Discipline</h3>
      <p>Believe in your practice, keep personal problems out of trading, no shortcuts, write your rules down, be patient for your setup, and learn from losses instead of chasing them.</p>
      <h3>Risk per trade</h3>
      <p>Max loss = balance × risk %. Lot size = max loss ÷ (stop distance × value per point). Example from the course: $1,000 at 2.5% = $25 max loss. With a small account, use the Exness Cent account and the <a href="/calculator">Risk calculator</a> so 0.01 lot does not risk too much.</p>
      <p>Pick your BraveFx version in the <a href="/lab">Strategy Lab</a> and only use one that made money on the unseen months.</p>`,
    keyPoints: ['Write your plan down and follow it.', 'At least three reasons for every trade.', 'Risk one percent per trade while learning.', 'Stop when you hit your loss limit.'],
    formulas: ['Max loss = balance × risk %', 'Lot size = max loss ÷ (stop distance × $ per point per lot)'],
    quiz: [
      { q: '$1,000 account, 2.5% risk. Max loss per trade?', options: ['$2.50', '$25', '$250'], answer: 1, explain: '1,000 × 0.025 = 25.' },
      { q: 'How many reasons should a trade have?', options: ['1', 'At least 3'], answer: 1, explain: 'Trend + zone + candle.' },
    ],
    practice: 'Write your plan (6 parts) in the Journal notes and read it before every session this week.',
    examples: null,
  },
];
