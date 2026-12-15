# Gold Coach: complete setup and user guide

This guide takes you from a clean Linux server to a working Gold Coach, with your coach's NCI strategy running, Telegram alerts, the MT5 robot trading on a demo account, and finally a careful move to a small real Cent account.

> **Read this first.** Gold Coach is an education and decision-support tool. Leveraged gold trading can lose money quickly, and no strategy (including this one) guarantees profit. Do every step on a **demo account** first. Only go live after the checks in section 11 are met.

**Time needed:** about 1–2 hours for the server, 30 minutes for the robot, then 2–4 weeks of demo testing.

---

## 1. What you are setting up

```
 Your phone / laptop ──HTTPS──►  nginx :443  ──►  Gold Coach (Node.js :3000)  ──►  MongoDB
                                    ▲                   │
 MT5 + GoldCoachEA ──HTTPS every 5 s┘                   ├──► Telegram (signals, briefings)
 (Windows VPS or Wine; your Exness                      └──► free price feeds (Twelve Data / Yahoo / gold-api)
  password stays inside MT5)
```

| Part | Where it runs | Job |
|---|---|---|
| **Gold Coach website** | Your Linux server | Lessons, live chart, signals, daily briefing, Strategy Lab, journal, robot control |
| **MongoDB** | Same server (or free MongoDB Atlas) | Stores logins, journal, settings, briefings |
| **nginx + certbot** | Same server | HTTPS (padlock) in front of the website |
| **MT5 + GoldCoachEA** | Windows VPS, or Wine on Linux | Places and manages trades on your Exness account |

Your **MT5 password is never given to the website**. The robot logs in inside MT5, and only sends the website your account number, balance and its own trades.

---

## 2. Prepare the server

You need: an Ubuntu 22.04 or 24.04 server with SSH access, and a domain or subdomain (for example `coach.yourdomain.com`).

### 2.1 Point your domain to the server

In your domain's DNS settings, add an **A record**: name `coach`, value = your server's public IP. Wait until `ping coach.yourdomain.com` shows your server's IP.

### 2.2 Basic packages, firewall and a service user

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y nginx unzip curl git ufw
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable
sudo adduser --disabled-password --gecos "" goldcoach      # the app runs as this user, not root
```

### 2.3 Node.js (current LTS)

```bash
curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash -
sudo apt install -y nodejs
node -v      # must be v20 or newer
sudo npm install -g pm2
```

### 2.4 MongoDB

**Option A: on the same server** (MongoDB 8.0, Ubuntu 24.04 "noble"; for 22.04 replace `noble` with `jammy`). Official instructions: https://www.mongodb.com/docs/v8.0/tutorial/install-mongodb-on-ubuntu/

```bash
curl -fsSL https://www.mongodb.org/static/pgp/server-8.0.asc | sudo gpg -o /usr/share/keyrings/mongodb-server-8.0.gpg --dearmor
echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] https://repo.mongodb.org/apt/ubuntu noble/mongodb-org/8.0 multiverse" | sudo tee /etc/apt/sources.list.d/mongodb-org-8.0.list
sudo apt update && sudo apt install -y mongodb-org
sudo systemctl enable --now mongod
mongosh --eval 'db.runCommand({ ping: 1 })'     # should print ok: 1
```

MongoDB listens only on `127.0.0.1` by default. Keep it that way (never open port 27017 in the firewall).

**Option B: MongoDB Atlas free cluster.** Create a free M0 cluster, add your server's IP under *Network Access*, create a database user, and copy the `mongodb+srv://...` connection string for `.env`.

> Without MongoDB the app still works and saves to `data/local-store.json`, but MongoDB is recommended on a server.

### 2.5 Upload and install the app

From your PC: `scp gold-coach.zip you@your-server:/tmp/`. Then on the server:

```bash
sudo -iu goldcoach
unzip /tmp/gold-coach.zip -d ~ && cd ~/gold-coach
npm ci --omit=dev
cp .env.example .env
```

---

## 3. Configure the app (.env)

Edit with `nano ~/gold-coach/.env`. The important values:

| Variable | What to put |
|---|---|
| `PORT` | `3000` (nginx forwards to it) |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/gold_coach`, or your Atlas string |
| `SESSION_SECRET` | A long random value: run `openssl rand -hex 32` and paste it. Keeps you logged in across restarts. |
| `PUBLIC_URL` | `https://coach.yourdomain.com` |
| `NODE_ENV` | `production` (secure cookies) |
| `TWELVE_DATA_API_KEY` | Free key from twelvedata.com (800 credits/day). Empty = Yahoo is used. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | See section 7 |
| `SPREAD_COST` | Your typical Exness gold spread in $, e.g. `0.35` (used by the Strategy Lab) |
| `BRIEFING_TIME`, `BRIEFING_NY`, `BRIEFING_NY_TIME` | Daily briefing times in Zambia time (default 09:30, NY update 14:30) |
| `NEWS_*` | High-impact news blackout (default 30 min before/after USD news) |

You do **not** need `ADMIN_PASSWORD` any more: you create your login on the website (section 5). If you prefer, `ADMIN_USER` + `ADMIN_PASSWORD` in `.env` create the first login automatically; remove the password from `.env` afterwards.

Quick test: `node server.js`, check it prints `Gold coach running on http://localhost:3000`, then press Ctrl+C.

---

## 4. Run it 24/7 and add HTTPS

### 4.1 Keep it running with pm2

```bash
# still as the goldcoach user, in ~/gold-coach
pm2 start server.js --name gold-coach
pm2 save
exit                                           # back to your sudo user
sudo env PATH=$PATH:/usr/bin pm2 startup systemd -u goldcoach --hp /home/goldcoach
```

Useful commands (as `goldcoach`): `pm2 logs gold-coach`, `pm2 restart gold-coach`, `pm2 status`.

*Prefer systemd?* See DEPLOY.md for a ready `gold-coach.service` file.

### 4.2 nginx

Create `/etc/nginx/sites-available/gold-coach`:

```nginx
server {
    server_name coach.yourdomain.com;
    client_max_body_size 2m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;          # live prices (Socket.IO)
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;      # needed for secure login cookies
        proxy_read_timeout 120s;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/gold-coach /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

### 4.3 Free HTTPS certificate

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d coach.yourdomain.com --redirect -m you@example.com --agree-tos
```

Certbot renews automatically. Test with `sudo certbot renew --dry-run`. Open `https://coach.yourdomain.com`: you should see the padlock and the Gold Coach setup page.

---

## 5. First login and the Getting Started checklist

1. On the server run `sudo -iu goldcoach pm2 logs gold-coach --lines 40`. Find the box that says **FIRST RUN** and copy the **one-time setup code**.
2. Open `https://coach.yourdomain.com/setup`. Enter the code, your name, a username and a password of at least 10 characters.
3. You are logged in and taken to this guide. The setup page then disables itself.
4. Open **Overview** (the home page). The **Getting started** card lists what is still missing and links to each step.

**Login security built in:** passwords are stored as bcrypt hashes; the login cookie is HttpOnly, SameSite and Secure over HTTPS; 5 wrong passwords lock that IP out for 15 minutes; requests from other websites are blocked. Change your password or log out of every device on the **Account** page (bottom of the sidebar).

**Forgot your password?** On the server: `sudo -iu goldcoach bash -c 'cd ~/gold-coach && npm run reset-password'`.

---

## 6. Choose your strategy in the Strategy Lab

The Lab tests every strategy version on gold history, first on older months (**training**) and then on recent months it never saw (**unseen**). Only the unseen result tells you something.

1. Open **Strategy Lab** in the sidebar and wait for the table (it can take up to a minute).
2. Find the NCI rows:
   - **NCI market structure (your coach): M15 base, H1 condition**: the beginner version (CKL + BRT zones). **Start here.**
   - **NCI starter: key level + imbalance**: the course's simple starter strategy.
   - **NCI full toolkit**: all zones (BRT, POI, CKL, UKL, IMB). More trades, more to master.
   - **NCI on H1 (H4 condition)**: fewer, bigger trades if you cannot watch M15.
   - **BraveFx versions (from the BraveFx Academy course)**: trend-line bounce, channel trading, S/R break & retest (conservative trader), chart patterns (flags, triangles, wedges, rectangles), the full trading plan (all setups) and the aggressive trader (breakouts without retest, M15). They take the direction from the H4 market structure and 50 EMA and enter on H1 (M15 for the aggressive one) with a reversal candle or a clear breakout close. Lessons 37–43 teach them; tick **BraveFx lines & patterns** on the Live chart to see the auto trend lines, channels, S/R zones, patterns and candles. The MT5 robot draws the sloped trend lines from **v1.3**.
   - **CNII (self-tuned, aggressive)**: built on NCI, with extra candle triggers (rejection pin bar, engulfing) and a fixed-RR option. Once a day it tries 48 settings on the older weeks of the last ~2 months, keeps the best, and tests it on the most recent weeks it never saw. The **CNII card** in the Lab shows both results and $100 at 3% and 5%. Only trust the "unseen recent weeks" line, and only use CNII when that line is green. **Re-tune now** runs it again.
   - **NCI aggressive (your coach)**: same NCI structure and patterns, but every zone (BRT, POI, CKL, UKL, IMB), a slightly wider zone, the pattern may come up to 6 candles after the zone touch, and targets from 1.5R. About twice as many trades, and more losers. Only after the normal NCI works for you on demo. For 3–5% risk and up to 3 trades a day, also switch on **Aggressive mode** on the Live signals page. When an NCI version is active, the Lab's "normal vs aggressive" table compares your coach's NCI with NCI aggressive and shows what would have happened to $100 at 1%, 3% and 5%.
3. Read each row: **trades**, **win rate**, **total R** and **max drawdown**, for training and unseen. Good signs: positive total R on *both*, a drawdown you could live with, and enough trades (10+) to mean anything.
4. Press **Use** on the NCI version you choose. The live signals, the MT5 robot and the daily briefing now follow it. (Pressing Use turns off the Lab's daily auto-pick; tick it again if you want the Lab to choose for you.)
5. Re-check the Lab every week or two. If the unseen result turns clearly negative, stop live trading and review.

> Your coach says M15 gives about **one good chance every 5 days**. Few signals is normal: patience is part of the method.

---

## 7. Telegram alerts and daily briefings

1. In Telegram, open **@BotFather**, send `/newbot`, follow the steps and copy the **token**.
2. Send your new bot any message (for example "hi").
3. In a browser open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy the number after `"chat":{"id":`.
4. Put both in `.env` (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`) and run `pm2 restart gold-coach`.
5. Open **Live signals** and press **Test alert**. You should hear the alert and your phone should get a Telegram test message.

**Daily briefing:** on weekdays at 09:30 Zambia time you get "Will we trade today? Buy or sell?" with the H1/M15 NCI structure, the zone to watch and what would cancel the idea. An update follows at 14:30 before New York. After 23:00 each briefing is graded right/wrong so you can see how reliable it is. Change times on the **Daily briefing** page.

---

## 8. Install the MT5 robot (Exness)

MT5 is a Windows program, so it runs on a **Windows VPS** (simplest) or **Wine** on Linux. Both options are in DEPLOY.md.

### 8.1 Create a demo account first
In your Exness Personal Area, open a **demo** account (choose the same type you will use live, ideally **Standard Cent**). Log in to it in MT5.

### 8.2 Get a robot token
Website → **MT5 robot** → **Create token**. Copy it (shown only once).

### 8.3 Install and compile the EA
1. Download `GoldCoachEA.mq5` from the MT5 robot page.
2. MT5 → **File → Open Data Folder** → `MQL5/Experts` → paste the file there.
3. Press **F4** (MetaEditor) → open `GoldCoachEA.mq5` → press **F7** (Compile). It must end with **0 errors**. If not, copy the errors and send them for a fix.

### 8.4 Allow the website in MT5
MT5 → **Tools → Options → Expert Advisors**:
- tick **Allow algorithmic trading**;
- tick **Allow WebRequest for listed URL** and add exactly `https://coach.yourdomain.com`.

### 8.5 Attach the robot
1. Open an **XAUUSD** chart (Cent: **XAUUSDc**; the robot also finds the symbol by itself).
2. Drag **GoldCoachEA** onto the chart. In **Inputs** set `ServerUrl` = your site, `Token` = your token. Leave **AllowRealAccount = false**.
3. Make sure the **Algo Trading** button in the toolbar is green.
4. On the website's **MT5 robot** page the status turns **Online** and shows your demo balance.
5. Press **Turn auto-trading ON**.

From now on the robot opens trades only when a signal says BUY NOW / SELL NOW and all daily rules allow it, always with stop loss and take profit. It moves stops to break-even and trails as the trade manager says, and every trade is written to your Journal.

### 8.6 Strategy marks on your MT5 chart
The robot also draws your active strategy on the chart it is attached to, refreshed on every new candle: for NCI the M / SM / P / D candle letters, P1/P2/P3 arrows, trend changes, the key level (CKL or UKL), recent high/low, BRT, POI and IMB boxes, ranges, and the live signal's entry, SL and TP. Put the chart on **M15** for NCI. Switch the strategy in the Strategy Lab and the marks change with it on the next candle. Turn them off with the input **DrawMarks = false**.

**Updating the robot to a new version:** download the new `GoldCoachEA.mq5`, replace the old file in `MQL5/Experts`, open it in MetaEditor and press **F7**. MT5 reloads the robot on your chart by itself and keeps your inputs (URL and token).

**Emergency stop:** MT5 robot page → **Close all robot trades now**, or turn Algo Trading off in MT5.

---

## 9. Your daily routine (how to use each page)

| When (CAT) | Page | What to do |
|---|---|---|
| 09:30 | **Daily briefing** / Telegram | Read the bias: buy, sell or no trade today, and the zone to watch. |
| Morning | **Live chart** | Tick *NCI candles & structure*. Check the KL, recent high/low, POI/BRT lines and any range. The right-hand checklist shows each NCI rule. |
| 10:00–21:00 | **Live signals** | Leave it open (or rely on Telegram). GET READY → BUY/SELL NOW → manage → exit. With the robot on, it does the clicking. |
| After each trade | **Journal** | Add how you felt and a note. Robot trades are logged automatically. |
| Evening | **Lessons**, **NCI 20 cases**, **Replay practice** | 20–30 minutes of practice. Aim for 16/20 on the cases. |
| Friday | **Journal** + Lesson 35 (PDCA) | Review the week: which rule did you break, what worked, what changes in your SOP. |

Other pages: **Overview** (everything at a glance), **Risk calculator** (lot size for any trade), **Strategy Lab** (section 6), **Account** (password, log out).

**Account and risk settings** live on the **Live signals** page: balance, account type (Cent / Standard) and mode (normal 1% risk, or aggressive 3–5% with automatic brakes). Start with **normal**.

---

## 10. Demo testing (2–4 weeks)

Run everything exactly as you would live, on the demo account:

- Robot on, NCI strategy chosen, normal risk mode.
- Do not interfere with robot trades unless the website says so.
- Every week, note in the Journal: number of trades, win rate, average R, biggest losing streak, and whether the briefings were right.

**Ready for real money only when all are true:**

1. At least **30 trades** in the journal (demo), or at least 4 weeks if trades are rare.
2. **Positive expectancy** (average R above 0) and a drawdown you were comfortable with.
3. The Strategy Lab's **unseen** result for your NCI version is positive on real data.
4. You scored **16/20 or more** on the NCI 20 cases at least twice.
5. You followed the SOP (Lesson 35) on 90% of trades.

If any is not met, keep practising. There is no rush: "Trading is a marathon, not a sprint."

---

## 11. Going live on an Exness Cent account

1. In the Exness Personal Area open a real **Standard Cent** account and deposit only money you can afford to lose. A Cent account shows the balance in US cents (USC), so $100 appears as 10,000 USC; this keeps the smallest trade small enough for 1% risk.
2. In MT5 check the gold symbol's contract size: right-click **XAUUSDc → Specification**. The website assumes 1 oz per lot on Cent; tell your developer if Exness shows something else.
3. On the website **Live signals** page set account type **Cent**, your balance in dollars, and **normal** mode (1% risk).
4. On the **MT5 robot** page tick **Allow real-money accounts** and type `REAL MONEY` to confirm.
5. In MT5 open the EA's inputs on the real account chart and set **AllowRealAccount = true**. Keep `MaxRiskPct` at 1–2 for the first month.
6. Watch the first 5 real trades closely. Compare them with what the website showed.
7. Keep the daily brakes: max 2 trades per day and stop after 2 losses (normal mode).

Real trading stays blocked unless **both** switches (website and EA) are on. Turn either off at any time to stop new real trades.

---

## 12. Maintenance and troubleshooting

### Updating to a new version
```bash
sudo -iu goldcoach
cd ~ && cp gold-coach/.env /tmp/gc.env
unzip -o /tmp/gold-coach.zip -d ~ && cd ~/gold-coach && cp /tmp/gc.env .env
npm ci --omit=dev && pm2 restart gold-coach
```

### Backups
```bash
mongodump --db gold_coach --out ~/backups/$(date +%F)       # daily, e.g. from cron
```
Also keep a copy of `.env`.

### Common problems

| Problem | Fix |
|---|---|
| Site shows "502 Bad Gateway" | App not running: `pm2 status`, `pm2 logs gold-coach`. |
| Logged out after every restart | Set `SESSION_SECRET` in `.env`. |
| Login works but you get logged out at once | nginx is missing `X-Forwarded-Proto`; or you use plain http while `NODE_ENV=production` (use HTTPS, or set `COOKIE_SECURE=false` only for testing). |
| "Demo data" badge at the top | The server cannot reach Twelve Data/Yahoo: check the key and outbound internet. |
| Robot says "add … in Tools > Options" | The WebRequest URL must match exactly, with `https://`. |
| Robot shows Offline | MT5 closed, VPS asleep or no internet. Broker SL/TP still protect open trades. |
| Error 5203 / TLS in MT5 | Update MT5; check the certificate with `sudo certbot certificates`. |
| No Telegram messages | Check the token and chat id; you must message the bot once first. |
| Forgot password | `npm run reset-password` on the server (section 5). |

---

## 13. Security checklist

- [ ] HTTPS works (padlock) and `http://` redirects to `https://`.
- [ ] Ports 3000 and 27017 are **not** open in the firewall (`sudo ufw status`).
- [ ] `SESSION_SECRET` is set; your password is at least 10 characters and not reused elsewhere.
- [ ] The robot token is only in MT5. If it ever leaks, press **Revoke** on the MT5 robot page and create a new one.
- [ ] `AllowRealAccount` stays `false` until section 10's checks are met.
- [ ] Backups of MongoDB and `.env` are running.
- [ ] Server updates: `sudo apt update && sudo apt upgrade` monthly.
