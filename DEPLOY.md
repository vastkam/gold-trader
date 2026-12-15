# Deploying Gold Coach + the MT5 robot

> **Start with GUIDE.md** (also in the app under *Guides & setup*): it is the full step-by-step guide. This file is the technical reference for the server and the robot.

Two things must run all the time:

1. **The website** (Node.js) on your Linux server, behind HTTPS.
2. **MetaTrader 5 with GoldCoachEA attached**, logged in to your Exness account. MT5 is a Windows program, so it needs either a Windows VPS or Wine on Linux (options below).

```
 MT5 + GoldCoachEA  ──HTTPS POST every 5 s──►  nginx :443  ──►  node server.js :3000  ──►  MongoDB
 (your Exness login stays here)                 (TLS)           (signals, manager, journal)
```

Your MT5 password is only ever typed into MT5. The robot sends your site only: account number, server name,
demo/real, balance, equity, currency and its own positions.

---

## 1. The website on your server (Ubuntu/Debian example)

```bash
# Node 20+ and MongoDB (or a free MongoDB Atlas cluster)
sudo apt update && sudo apt install -y nginx
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs

unzip gold-coach.zip && cd gold-coach
npm ci --omit=dev
cp .env.example .env
nano .env        # see the variables below
node server.js   # quick test, then Ctrl+C
```

Important `.env` values on a server:

| Variable | Why |
|---|---|
| `SESSION_SECRET` | Random secret for the login cookie (`openssl rand -hex 32`). |
| `ADMIN_USER` / `ADMIN_PASSWORD` | Optional: create the first login from `.env` instead of the `/setup` page (remove the password afterwards). |
| `PUBLIC_URL` | e.g. `https://coach.example.com`, shown in the setup steps. |
| `MONGODB_URI` | Your MongoDB. Without it the app saves to `data/local-store.json` (fine for one user, but back it up). |
| `TWELVE_DATA_API_KEY` | Free key for real XAU/USD candles. Yahoo is used if empty. |
| `NODE_ENV=production` | Login cookie is only sent over HTTPS. |

### Keep it running (systemd)

`/etc/systemd/system/gold-coach.service`:

```ini
[Unit]
Description=Gold Coach
After=network.target

[Service]
WorkingDirectory=/opt/gold-coach
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=5
User=goldcoach
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

```bash
sudo useradd -r -s /usr/sbin/nologin goldcoach && sudo cp -r . /opt/gold-coach && sudo chown -R goldcoach /opt/gold-coach
sudo systemctl daemon-reload && sudo systemctl enable --now gold-coach
journalctl -u gold-coach -f
```

(pm2 works too: `pm2 start server.js --name gold-coach && pm2 save && pm2 startup`.)

### nginx + free HTTPS

MT5's WebRequest should talk to a normal HTTPS address on port 443. `/etc/nginx/sites-available/gold-coach`:

```nginx
server {
    server_name coach.example.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;      # Socket.IO live updates
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
    # Optional: slow down token guessing on the robot endpoints
    # location /api/ea/ { limit_req zone=ea burst=20; proxy_pass http://127.0.0.1:3000; ... }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/gold-coach /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx && sudo certbot --nginx -d coach.example.com
```

Keep port 3000 closed to the internet (`ufw allow 'Nginx Full' && ufw allow OpenSSH && ufw enable`).

---

## 2. Keeping MT5 running: pick one

### Option A: Windows VPS (simplest, most reliable)

- Any small Windows VPS works (2 GB RAM is enough for one MT5). Choose one close to Exness's servers (London/Europe) for lower latency.
- Exness offers a free VPS to clients who meet their deposit/volume conditions. A $100 account usually does not qualify. Check your Exness Personal Area.
- Install MT5 from your Exness Personal Area, log in, attach the robot (steps below), and disconnect from Remote Desktop **without signing out** (just close the window), so MT5 keeps running.
- Turn off Windows automatic restarts for updates, or add MT5 to Startup and enable “auto-login” so it comes back after a reboot.

### Option B: Wine on your Linux server

MetaQuotes publishes an official Linux install script that sets up Wine and MT5:
https://www.metatrader5.com/en/terminal/help/start_advanced/install_linux

MT5 needs a screen, so on a headless server run it in a virtual display and use VNC once to log in and attach the robot:

```bash
sudo apt install -y xvfb x11vnc fluxbox
Xvfb :99 -screen 0 1280x800x24 &   export DISPLAY=:99
fluxbox &
# install with the official script (it downloads Wine + MT5), then:
wine "$HOME/.mt5/drive_c/Program Files/MetaTrader 5/terminal64.exe" &
x11vnc -display :99 -localhost -forever -nopw &
# from your PC: ssh -L 5900:localhost:5900 you@server   then open a VNC viewer on localhost:5900
```

Then log in to Exness in MT5, attach the robot, and tick “Allow WebRequest” for your site. Wrap Xvfb, fluxbox and MT5 in a systemd service (or tmux/screen) so they restart. MT5 under Wine works for most people, but it is not officially supported; if you see odd crashes, use Option A.

Community Docker images with MT5 + Wine + VNC also exist. Read their Dockerfile before using one, because the image will see your trading account.

If MT5 runs on the **same** server as the website, you can still use `https://coach.example.com` as `ServerUrl` (recommended), so the token always travels over TLS.

---

## 3. Attach the robot

1. Website → **MT5 robot** → **Create token** (copy it, it is shown once).
2. MT5 → File → Open Data Folder → `MQL5/Experts` → copy `GoldCoachEA.mq5` (also downloadable from the MT5 robot page).
3. MetaEditor (F4) → open it → **Compile** (F7). It should say `0 errors`. If it shows errors, copy them and send them back.
4. MT5 → Tools → Options → Expert Advisors: tick **Allow algorithmic trading** and **Allow WebRequest for listed URL**, and add `https://coach.example.com`.
5. Open an **XAUUSD** chart (Cent account: **XAUUSDc**), drag **GoldCoachEA** onto it. Inputs: `ServerUrl`, `Token`. Leave `AllowRealAccount=false`.
6. The **Algo Trading** toolbar button must be green. The chart shows a status line; the MT5 robot page shows **online**.
7. Press **Turn auto-trading ON** on the website.

### Robot inputs

| Input | Default | Meaning |
|---|---|---|
| `ServerUrl` | – | Your website (https). |
| `Token` | – | From the MT5 robot page. |
| `PollSeconds` | 5 | How often it asks the website. |
| `TradeSymbol` | auto | Empty = chart symbol, or the first of XAUUSD / XAUUSDm / XAUUSDc / GOLD that exists. |
| `AllowRealAccount` | false | Must be true **and** “allow real-money accounts” on the website for real trades. |
| `MaxLots` | 1.00 | Hard cap per trade. |
| `MaxRiskPct` | 5 | Caps the website's risk %. |
| `MinLotOverRisk` | 1.3 | If even the minimum lot risks more than planned, allow up to 1.3× the planned risk, otherwise skip. |
| `MaxSpread` | 0.60 | Skips entries when the spread (in $) is wider... |
| `MaxSpreadPctOfStop` | 10 | ...or wider than 10% of the stop distance. |
| `ExtraDrift` | 0.50 | Allowed $ difference between the website's price feed and your broker's price. |
| `NewsFilter` | true | No new trades 30 min before/after high-impact USD news (MT5's built-in economic calendar; the website checks Forex Factory too). |
| `FridayCutoffCAT` | 21 | No new trades on Friday from 21:00 Zambia time (weekend gap risk). |
| `RolloverFromCAT` / `RolloverToCAT` | 23 / 2 | No new trades 23:00–02:00 CAT (daily rollover spreads, Monday open gap). |
| `DrawMarks` | true | Draws the active strategy's marks on the chart (v1.2). |
| `MarksBars` | 300 | Closed candles sent to the website for the marks. |
| `MarksCandles` | 150 | How many recent candles get candle-type / pattern labels. |
| `MarksCandleLabels` | true | Show the M / SM / P / D letters (NCI). |
| `MarksFontSize` | 8 | Label size. |
| `Magic` | 20261213 | Marks the robot's trades. It never touches other trades. |
| `SlippagePoints` | 50 | Max slippage. |
| `OrderRetries` | 3 | Retries on requote / price changed / timeout. Before each retry it checks the order did not already go through. |

### Chart marks (v1.2+, trend lines need v1.3)

On every new candle (and whenever the signal status changes) the robot sends the chart's own closed candles to `POST /api/ea/marks`. The website analyses them with the **active strategy** and the robot draws the result, so the marks sit exactly on your broker's prices and times:

- **NCI**: candle letters M (Maru, green), SM (special Maru), P (Pinbar, blue), D (Doji, red); P1/P2/P3/SC1/SC2 pattern arrows; TREND UP/DOWN, VB (valid breakout), FBO (fake breakout); KL line labelled CKL or UKL; recent high/low; BRT; POI and IMB boxes; range box; the H1 cycle-end zone when M15 runs against H1.
- **BraveFx**: HH/HL/LH/LL labels, sloped trend lines and channels (robot **v1.3** or newer; older versions skip them), the nearest support/resistance zones (3+ touches), chart-pattern boxes (FLAG, TRI, WEDGE, RECT...) and reversal-candle codes (HAM hammer, ENG+/ENG- engulfing, TWZ tweezer, 3IN three inside, STAR shooting star...). Use **H1** for most BraveFx versions, M15 for the aggressive one.
- **Gold Trend Pullback / breakout**: HH/HL/LH/LL structure labels and support/resistance lines.
- **Always**: the live signal's entry, SL and TP (shifted onto your broker's price), or the zone to watch when the status is GET READY.

Marks work on M1–D1. Use **M15** for NCI entries (the H1 condition is checked by the website). All marks are named `GCM_…` and are removed when the robot is removed. Set `DrawMarks=false` to turn them off.

### Built-in protections

- **No double orders:** each order carries the signal id in its comment; before trading (and before every retry) the robot checks open positions and the last 3 days of history for it. The website also refuses a signal already in the journal.
- **Restart-safe:** after a restart it re-adopts its open positions, and reports closes that happened while it was off (from MT5 history).
- **Website down:** reports are queued and re-sent; broker SL/TP keep protecting open trades.
- **Broker rules:** respects stops level and freeze level, volume min/step/max/limit, symbol trade mode (close-only etc.) and free margin. If a broker ever fills without a stop, it sets the stop at once or closes the trade.
- **Manager commands** (break-even, trail, close) are retried for about 5 minutes if the broker refuses (freeze level, requote); stops only ever move in your favour.
- Cannot run in the Strategy Tester (it needs the live website); use the website's Strategy Lab for testing.

### What happens on each check

- Website off / token wrong / real account blocked → no new trades. Open robot trades keep their broker SL/TP.
- Signal says BUY NOW or SELL NOW and the daily rules allow it → lot = (balance × risk %) ÷ (loss of 1 lot at the stop, calculated by MT5), rounded down, then **market order with SL and TP**.
- Trade manager says move stop / trail / exit early / close before the weekend → the robot does it (each can be switched off on the MT5 robot page). Stops only ever move in your favour.
- Every open and close is written to the Journal; the website's balance follows your MT5 balance, so aggressive-mode brakes use real numbers.

### If something goes wrong

- Chart says “add … in Tools > Options”: the URL is missing from the WebRequest list (must match exactly, including https).
- Error 5203 / TLS errors: update MT5 to the latest build and make sure your certificate is valid (certbot).
- Website shows the robot **offline**: MT5 closed, VPS asleep, or no internet. Broker SL/TP still protect open trades.
- Emergency: **Close all robot trades now** on the MT5 robot page, or simply remove the EA from the chart / turn Algo Trading off in MT5.
