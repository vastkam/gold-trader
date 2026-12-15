# Gold Coach: a practical XAU/USD trading teacher

A private website that coaches you on gold (XAU/USD) with real data: your coach's **NCI market structure** method and the **Gold Trend Pullback** strategy, live signals, daily briefings, a Strategy Lab and an MT5 robot.

> **Deploying on your server? Follow GUIDE.md** (also in the app under *Guides & setup*, and as GUIDE.pdf). It covers the server, MongoDB, pm2, nginx, HTTPS, first login, Telegram, the MT5 robot, demo testing and going live on an Exness Cent account.

- **Login and design**: professional login page with a first-run setup (one-time code from the server log), bcrypt-hashed password in MongoDB, secure session cookie, login rate limiting, Account page (change password, log out everywhere), `npm run reset-password`. Sidebar layout that works on phones, an **Overview** home dashboard with a Getting Started checklist, and in-app **Guides**.

- **Live chart (/coach)**: candlestick charts (M15, H1, H4, D1) with auto-drawn support/resistance, market structure (HH/HL/LH/LL), EMA 50/200, daily pivots, Fibonacci and a full trade plan. A 7-rule checklist runs on the latest data and tells you VALID / ALMOST / NO TRADE.
- **Strategy Lab (/lab)**: tests 8 strategy versions (classic pullback, break-even management, overlap hours only, strict 3-reason entries, 1:3 targets, H4-only trend, wider stops, and a London breakout of the Asian range) on all available history. Each is tested on older months (training) and on the most recent months it never saw (unseen), with a spread cost on every trade. A strategy is only recommended if it made money on both. One click makes it drive your live signals. With real data, the Lab re-checks once a day and switches live signals to the strategy that passes the unseen-months test (8+ trades); picking one yourself turns this off.
- **Daily market briefing (/briefings)**: every weekday at 09:30 CAT (before London) and optionally 14:30 (before New York): trend and structure on every timeframe (M5, M15, M30, H1, H4, D1, W1) with a star on the ones your active strategy uses and a one-line "follow these" summary, last break of structure, likely side (buy, sell or stay out) with a confidence level and reasons for and against, the zone and the prices where a setup would trigger, the expected scenario, the invalidation level, the Asian range, today's high-impact news and whether a setup is likely today. Sent to Telegram, shown on the dashboard, read out loud. Each briefing is graded after the day (right / wrong / flat / missed) with a short lesson; "Fill in the last 10 weekdays" creates graded examples straight away.
- **MT5 robot (/autotrade)**: a robot (Expert Advisor, `public/ea/GoldCoachEA.mq5`) runs in your own MT5, polls the site for signals with a secret token, places trades with lot size, stop loss and take profit, and follows the trade manager (break-even, trailing, early exit). Your MT5 password never goes to the website. Demo accounts only unless you allow real money in two places. Kill switch and close-all on the page. The robot also draws the active strategy's marks (NCI candle types, patterns, key levels, POI/BRT/IMB, ranges, signal entry/SL/TP) on the MT5 chart. Protections: max spread, high-impact news blackout, no entries Friday evening or around the daily rollover/Monday open, no double orders after restarts, retries, freeze/stops-level checks. See **DEPLOY.md** for hosting, HTTPS and keeping MT5 running (Windows VPS or Wine).
- **Aggressive mode (on /signals)**: set your balance and account type (Standard or Exness Cent) and the coach sizes every signal for you, in cent lots on a Cent account. Normal mode = 1% risk, H1 entries, max 2 trades a day. Aggressive mode = your choice of 3, 4 or 5% risk, M15 entry candles inside the same H1 zones (D1 + H4 trend still required, tighter 1 ATR stop), max 3 trades a day. Brakes: stop for the day after 2 losses, and risk drops to 2% by itself while the account is 20% or more below its peak. Switching it on shows a plain losing-streak table and needs an "I understand" tick. Closing a signal trade updates the balance automatically. The Strategy Lab compares H1 vs M15 entries and what $100 would have become at 1%, 3% and 5% over the same weeks.
- **Live signals (/signals)**: on every H1 candle close the coach checks the 6 market rules using only closed candles (no repainting). Status shows WAIT / GET READY (price near a 2+ reason zone) / BUY NOW or SELL NOW (entry, stop, target, lot size for your balance) / DO NOT CHASE. Daily safety rules block new signals after 2 trades, 2 losses, or while a trade is open.
- **Trade manager**: press "I took this trade" and the coach watches it on every tick: move stop to break-even at +1R, trail the stop after +1.5R, take profit at target, exit early if H1 structure breaks against you, warnings if the higher-timeframe trend flips, the trade stalls for 24 h, or the weekend is near. Alerts by sound, voice, browser pop-up and (optional) Telegram to your phone.
- **Voice teacher**: press “Teach me” on any lesson (or on the Live coach page) and the coach explains out loud, step by step, while it points at candles, draws lines, zones and Fibonacci on the live chart. Uses the browser's built-in speech (free, no key). Pause, skip, speed and voice controls; “Captions only” for silent mode. Best voices: Chrome or Edge.
- **Drawing tools** like TradingView: trend line, horizontal level, zone box, Fibonacci retracement, text notes. Select, drag, colour, magnet snap, Delete, Ctrl+Z undo. Saved in MongoDB and shown on every timeframe. Shortcuts: V select, T trend, H level, R zone, F fib, N note, Esc cancel.
- **Live price** pushed to the browser with Socket.IO; analysis refreshes every minute with AJAX.
- **36 lessons in 8 modules** (Foundations, Reading the market, Key levels, Entries and exits, Money and mind, The strategy, and your coach's NCI course in modules 7 and 8), in plain simple English. Each has an "in simple words" summary, key points, formulas, 2–3 quiz questions and a practice task.
- **Real history examples** in each lesson: the app scans past gold data (days, weeks and a month ago) for bounces at support, breakout retests, breaks of structure, EMA crosses, Fibonacci pullbacks, pivot reactions, entry candles and stop placement, shows each on the chart and explains what happened next, including the ones that failed.
- **Backtest** (Lesson 21): replays the past weeks candle by candle using only data known at the time, and lists every trade the rules would have taken with win rate, total R, worst losing streak and drawdown.
- **Replay practice** (/practice): the future is hidden, you choose buy, sell or skip, then watch what really happened and compare with the checklist.
- **Risk calculator** with every formula shown, losing-streak table and break-even win rates.
- **Journal** stored in MongoDB: win rate, expectancy (R), profit factor, equity curve, rules followed.

Built with Node.js, Express 5, EJS, MongoDB (Mongoose), Socket.IO, AJAX (fetch) and TradingView lightweight-charts.

> Education only, not financial advice. Leveraged gold trading can lose you money quickly, and no strategy guarantees profit.

## 1. Install

You need **Node.js 20 or newer** (https://nodejs.org).

```bash
cd gold-coach
npm install
copy .env.example .env      # Windows   (macOS/Linux: cp .env.example .env)
```

## 2. Get real gold data (free)

1. Sign up at https://twelvedata.com (free Basic plan: 800 credits a day, 8 a minute, includes XAU/USD).
2. Copy your API key into `.env`:
   ```
   TWELVE_DATA_API_KEY=your_key_here
   ```

Without a key the app uses Yahoo Finance gold futures (`GC=F`, no key, unofficial and a few dollars away from spot). If neither is reachable it switches to **demo practice data** and shows a red banner.

Live price is polled every 120 s on Twelve Data (to stay inside the free limit), 20 s on Yahoo. Change it with `LIVE_POLL_SECONDS`.

## 3. MongoDB (for the journal and lesson progress)

Pick one:

- **Local**: install MongoDB Community Server (https://www.mongodb.com/try/download/community). The default `MONGODB_URI=mongodb://127.0.0.1:27017/gold_coach` then works.
- **Cloud (free)**: create a free MongoDB Atlas cluster (https://www.mongodb.com/atlas) and paste its connection string into `MONGODB_URI`.

If MongoDB is not running, the app still works and saves to `data/local-store.json`. The footer shows which storage is in use.

## 4. Run

```bash
npm start          # http://localhost:3000
npm run dev        # restarts on file changes
npm run demo       # force demo data (offline practice)
npm run reset-password   # reset or create a website login from the console
```

On the first start the console prints a **one-time setup code**. Open the site, it goes to `/setup`, enter the code and create your login.

## Live signals: honest limits

- Signals follow fixed rules. They will often lose; past-data tests show losing streaks. Nothing here predicts the market.
- Free data is a few seconds to a couple of minutes behind your broker, and spot prices differ slightly between brokers. Always put the stop loss and take profit on your broker the moment you enter.
- Keep the Signals tab open (or set up Telegram) to receive alerts. The app only places trades if you connect the MT5 robot and switch auto-trading on.
- Aggressive mode makes both wins and losses bigger. At 5% risk, 10 losses in a row take $100 down to about $60, and you then need +67% to get back. Try it on a demo account for at least two weeks first.
- Exness Cent: the app assumes 1 oz per cent lot on XAUUSDc (so 0.01 cent lot = 1 US cent per $1 move). Check "Contract size" in MT5 (right-click the symbol > Specification) and tell the coach your balance in dollars (USC ÷ 100).
- In demo mode the "Simulate a signal" button lets you try the full alert → trade → manager flow at any time.

### "Why no trade today?" and price-feed checks (added 2026-12-14)
- **Live signals → Why no trade today?** replays every entry candle that closed today (Zambia time) with your active strategy and lists which rule stopped each one (for NCI: H1 vs M15 trend, zone, pattern, RR, range, session...), the H1/M15 trend timeline, the price-feed state, Twelve Data credits used and what the robot saw.
- New status **PRICE FEED PROBLEM**: when the candles stop updating (provider down, or Twelve Data's free 800 daily credits used up), the site now says so and blocks signals, instead of quietly showing "no trade".
- Fixed: after 5 failed gold-api.com price checks in a row, the site used to switch the live price to Twelve Data every 10 seconds for good (~360 credits an hour), which could use up the free daily credits and freeze the candles for the rest of the day. Now gold-api is retried every 5 minutes and Twelve Data is asked at most every 2 minutes.
- Without a Twelve Data key the site uses Yahoo (free, unofficial). If Yahoo refuses one timeframe, that timeframe used to switch silently to DEMO (made-up) candles while the others stayed real, so H1 and M15 compared real with fake prices and rarely agreed. That now shows as PRICE FEED PROBLEM and blocks signals. The Yahoo live-price fallback is also limited to once every 30 s so it does not get the server blocked.
- Fixed: when the provider failed, every page and check asked it again straight away. Now it waits 60 seconds between retries and marks the old candles as stale.

## How the strategy works (short version)

1. Trade only London/New York hours: about 10:00–24:00 CAT, best 15:00–19:00.
2. D1 and H4 trends must agree. That is your only direction for the day.
3. H1 structure supports it (HH/HL for buys, LH/LL for sells).
4. Price pulls back into a zone with 2+ confluences: S/R, Fibonacci 38.2–61.8%, daily pivot, EMA 50.
5. An H1 candle confirms (engulfing, pin bar, strong close).
6. Stop beyond the zone and at least 1.5 × ATR(14). Target next S/R, minimum 1:2.
7. Risk 1%: `lots = (balance × 1%) / (stop $ × 100)`, rounded down (× 1 instead of × 100 for cent lots). Max 2 trades a day. Aggressive mode: 3–5% risk, M15 entry candle, max 3 trades a day, same 2-loss stop.

## Your coach's NCI method

The NCI market structure course is built in: candle types, P1/P2/P3 patterns, key levels, POI/BRT/CKL/UKL zones, market cycle, ranges and gaps, a chart overlay, lessons 23 to 36 with a 20-case graded assignment (/nci-cases), and four NCI versions in the Strategy Lab that can drive the signals, the robot and the briefing. See **NCI-IMPLEMENTATION.md** for the exact rules and assumptions.

## Project layout

```
server.js               Express + Socket.IO + live price loop
routes/api.js           JSON API (candles, analysis, journal, progress)
routes/pages.js         EJS pages
services/marketData.js  Twelve Data / Yahoo / demo providers + cache
services/analysis.js    EMA, ATR, swings, structure, S/R, pivots, Fibonacci
services/strategy.js    Gold Trend Pullback checklist + position sizing
services/examples.js    Finds teaching examples in past data
services/backtest.js    Walk-forward backtest of the strategy
services/signals.js     Live signal engine + trade manager
services/lab.js         Strategy Lab (8 variants, training vs unseen test)
services/breakout.js    London breakout of the Asian range strategy
services/m15.js         M15 entry triggers inside H1 zones (aggressive mode)
services/account.js     Balance, Cent/Standard, normal/aggressive mode, drawdown brake
services/briefing.js    Daily market briefing, scheduler and grading
services/news.js        High-impact news blackout (Forex Factory calendar)
services/autotrade.js   Bridge for the MT5 robot (token, poll, commands, journal sync)
public/ea/GoldCoachEA.mq5  The MT5 Expert Advisor (compile in MetaEditor)
DEPLOY.md               Server, nginx/HTTPS, Windows VPS or Wine, robot setup
services/notify.js      Optional Telegram alerts
services/store.js       MongoDB storage with local-file fallback
public/js/narrator.js   Voice teacher (Web Speech API) with captions
public/js/lesson-scripts.js  Spoken lesson scripts + chart demonstrations
data/lessons.js         Lesson content (edit freely)
views/, public/         EJS templates, CSS, browser JS
```
