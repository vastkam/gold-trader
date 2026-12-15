# Your coach's NCI market structure method in Gold Coach

Source: "Market structure course 1" (NCI) that you uploaded. Code: `services/nci.js`.

## Where it is used
| Place | What it does |
|---|---|
| **Strategy Lab** (`/lab`) | Four NCI versions to compare with the others: `NCI market structure (M15 base, H1 condition)` (CKL + BRT, the beginner default), `NCI starter: KL + IMB (M15)`, `NCI full toolkit` (BRT + POI + CKL + UKL + IMB), `NCI on H1 (H4 condition)`. Press **Use** on one to make it drive everything below. |
| **Live signals** (`/signals`) | Checks the NCI rules on every closed M15 candle (or H1 for the H1 version). Says NO TRADE when H1 and M15 trends disagree, WAIT inside a range. |
| **MT5 robot** | Gets the NCI signals the same way as before (no EA change needed). Real accounts still blocked unless you turn it on in two places. |
| **Daily briefing** | Adds an NCI line: H1 trend, M15 trend, key levels, range. When NCI is the active strategy, the bias and zones come from NCI. |
| **Live coach chart** | Tick **NCI candles & structure**: M / SM / P / D candle marks in the course colours (Maru green, Doji red, Pinbar blue), P1/P2/P3 pattern arrows, TREND and VB (valid breakout) marks, KL, recent high/low, BRT, IMB and range lines. The right-hand check shows the NCI checklist. |
| **Lessons** | Module 7 (lessons 23–28) and module 8 (29–36): market cycle, the four entry zones, special cases and fake breakouts, range rules, base-timeframe psychology quiz, TF/2 (reference), interactive SOP + PDCA, and the 20 graded cases at `/nci-cases`. All with real past examples and the voice teacher. |

## The rules as coded (SOP)
1. **H1 condition**: H1 NCI trend must equal M15 trend (CKL). Only the full toolkit also allows UKL: the key level against H1, with the target capped at the H1 key level / POI.
2. **Market cycle**: if M15 runs against H1 and its wave already reached the H1 key level / POI, the cycle has finished: wait for a new M15 trend.
2. **Structure**: M15 key level (KL) and recent high/low defined. Trend changes only on a valid breakout of the KL.
3. **Not in a range**, no gap in the last 4 candles.
4. **Zone**: in the last 4 candles price touched the KL (CKL/UKL), the BRT (old recent high/low after a breakout), the POI (order block) or an IMB (fair value gap), depending on the version. Zone padding 0.35 × ATR.
5. **Momentum**: no counter-trend Maru bigger than 1.5 × median candle in the last 2 candles.
6. **Confirmation**: a valid P1, P2, P3, SC1 or SC2 pattern in the trend direction on the last closed candle.
7. **Plan**: entry at the close, stop behind the zone, TP at the recent high/low, only if RR ≥ 2 (the course's beginner rule).
8. London/New York session, news filter, rollover and Friday filters as before.

## NCI aggressive (added 2026-12-13)

A separate Lab strategy `nci_aggr`; the original `nci` is unchanged.

- Same engine, same patterns (P1/P2/SC1/SC2/P3), same trend and range rules, M15 base with H1 condition.
- Looser in four places: zones = KL (CKL and UKL), BRT, POI and IMB; zone padding 0.5 x ATR (normal 0.35); the pullback may touch the zone up to 6 candles before the pattern (normal 4); minimum reward 1.5R (normal 2R).
- Meant to be used with Aggressive mode (Live signals page): 3-5% risk, max 3 trades a day, stop after 2 losses, risk cut to 2% when 20% below the peak.
- The Lab's comparison table, when an NCI version is active, runs NCI normal (max 2/day) against NCI aggressive (max 3/day) on the same M15 weeks and shows $100 at 1%, 3%, 5%.
- M5 entries inside M15/H1 zones were not added: the data feed has no M5 candles yet.
- On demo data it gave about twice the trades and still lost; real-data results are unknown. More trades + higher risk = bigger swings both ways.

## CNII (self-tuned, added 2026-12-13)

`services/cnii.js`, Lab strategy `cnii`. NCI structure engine plus:
- extra triggers (rules.rejection): rejection pin bar (wick >= 50% of the candle, close in the trend 40%) or engulfing candle, at a zone;
- target option (rules.tpMode = 'fixed'): always rrMin x the stop instead of the recent high/low.
- Grid: zones {KL+BRT, KL+BRT+POI, all incl. IMB/UKL} x RR {1.5, 2} x target {recent, fixed} x extra triggers {off, on} x zone lookback {4, 6} = 48 settings, padAtr 0.5.
- Tuned on the first 65% of the M15 history (about 6 weeks), picked by total R with 6+ trades, then tested on the last 35% (about 3 weeks). "Recommended" only if training and unseen are both positive with 3+ unseen trades.
- Re-tunes once a day (key = data source + day), on startup, and with "Re-tune now". Settings saved in setting `cnii`; signals, robot and chart marks use them.
- Max 3 trades a day, stop after 2 losses; use with Aggressive mode for 3-5% risk.
- Picking the best of 48 on past weeks overfits: the training line always looks good. On demo data the chosen setting made +7.6R on training and -1.1R on unseen weeks.

## Assumptions (where the course was vague or only had pictures)
| Rule | Number used | Setting in `CFG` |
|---|---|---|
| Maru | body ≥ 70% of candle | `maruBody` |
| Special Maru | body ≥ 50%, close in last 10%, long tail | `smaruBody`, `smaruClose` |
| Pinbar "big" | body < 50% and length ≥ median of last 20 candles | `pinBody`, `bigVsMedian` |
| Doji "small" | length < 0.5 × median | `smallVsMedian` |
| P1 "same size" | shorter ≥ 70% of longer | `p1Similar` |
| P2 "big Maru" | ≥ average of the last 5 Marus | — |
| P2 small candle | ≤ 30% of the Maru, stays beyond its 50% | `p2Small` |
| Breakout | > 30% of the Maru body beyond the line | `p2BreakBody` |
| P3 confirmation | within 4 candles | `confirmWithin` |
| Range | ≥ 3 closes inside a Maru/Pinbar at least 1.2 × median; ends on a valid breakout or 3 closes outside | `rangeMin`, `rangeAnchorVsMedian`, `rangeExitCloses` |
| Gap | open more than 0.3 × median away from last close; skip 4 candles | `gapVsMedian`, `gapSkip` |
| Starting trend | direction of the first 50 candles | — |
| POI (order block) | last opposite-colour candle at/before the pullback extreme that led to a valid breakout or trend change; used up when price closes through it | — |
| UKL | M15 key level against the H1 trend; target = nearer of M15 recent high/low and H1 KL/POI | — |
| Market cycle end | M15 against H1: nearest H1 KL or H1 POI in front of price | — |
| SC1 | two Marus each ≥ 50% of the biggest of the 5 candles to the left, 3rd candle closes beyond both | — |
| SC2 | two normal candles each ≥ 50% of the biggest of the last 5 Marus, then a Maru (≥ 50% of the left big candle) closing beyond both | — |
| Fake breakout | close beyond the recent high/low or KL with no valid pattern, back inside within 3 candles | — |
| Low-liquidity range | 4+ Dojis in a row (noted only, does not block trades) | — |
| Base-timeframe quiz | mostly A → any TF, mostly B → M15+, mostly C → H4+ (mixed answers lean to the more careful one) | — |

## Not implemented yet
- **M5 risky-zone check and M5 trailing**: no M5 data feed is used. The trade manager still moves to break-even at +1R and trails as before.
- **TF/2 (advanced)**: taught as reference only, as your coach labels it; signals use the T standard.
- The coach's 20 cases were pictures, so the assignments are generated from real gold history instead (cases 19–20 in the course used Nasdaq and BAC).

## Honest notes
- On demo (random) data NCI gives very few trades: about 1 to 7 in 10 weeks of M15. Your coach also says M15 gives about one RR-3 chance every 5 days, so few trades is expected.
- Nothing is proven until the Lab runs on real gold data on your server. Check the **unseen months** column before trusting it, and trade it on demo first.
