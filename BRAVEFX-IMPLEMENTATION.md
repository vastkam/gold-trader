# BraveFx Academy method in Gold Coach

Coded from the 20 BraveFx Academy PDFs (trend lines, tips for drawing trend lines, channels, support & resistance, advanced S/R tips, market structure, price action, Japanese candlesticks, chart patterns, flags, triangles, wedges, rectangles, trend following, aggressive vs conservative traders, forex market analysis, fundamental analysis, trading plan, trading discipline, risk per trade).

Engine: `services/bravefx.js`. Lab strategies (type `bravefx`):

| Id | What it trades | Entry TF / trend TF | Min RR |
|---|---|---|---|
| bfx_tl | Trend-line bounce + reversal candle | H1 / H4 | 2 (target: next level or last swing) |
| bfx_channel | Channel support (resistance) bounce, TP at the other side | H1 / H4 | 1.5 |
| bfx_sr | S/R (3+ touches) break, retest, reversal candle (conservative trader) | H1 / H4 | 2 |
| bfx_pattern | Flag / pennant / triangle / wedge / rectangle breakout after a flag pole | H1 / H4 | 1.5 (target: pole projected) |
| bfx_plan | All of the above | H1 / H4 | 1.5 |
| bfx_aggr | Aggressive trader: first strong close through S/R (2+ touches) or out of a pattern, plus trend-line bounces; fixed 1.5R; 3 trades a day | M15 / H1 | 1.5 |

## Rules as coded
- Trend (market structure + multiple time frames + MA tip): the trend TF's last two confirmed swing highs and lows make HH+HL (up) or LH+LL (down), and its close is on that side of the 50 EMA. The entry TF must not show the opposite structure. Ranging = no trade ("if a chart confuses you, stay out").
- Swing points: fractals of depth 3, only used once confirmed (3 candles later), so backtests do not see the future.
- Trend line: through 2+ swing lows (up) / highs (down) in the last 160 candles, slope at most 0.6 ATR per candle, never closed through by more than 0.25 ATR, the one with the most touches (within 0.35 ATR). Treated as a zone of +/- 0.35 ATR. Entry needs the line touched in the last 2 candles, the close on the right side, and a reversal candle.
- Channel: parallel line through the furthest high (low) since the line started, needs 1+ touch on that side and a width of 2+ ATR.
- S/R: confirmed swing points within 0.6 ATR of each other in the last 300 candles; valid with 3+ touches (2 in the aggressive version). Break = close 0.3 ATR beyond; retest = price back to the zone within 30 candles while closes stay on the new side.
- Chart patterns: flag pole of 2.5+ ATR within 12 candles, consolidation of 8-30 candles no taller than 75% of the pole that keeps 40%+ of it, regression lines through highs and lows classify it (flat/rising/falling), entry on a strong candle (body >= 50%) closing 0.1 ATR beyond the pattern.
- Reversal candles: hammer, inverted hammer, bullish engulfing, tweezer bottoms, three white soldiers, three inside up and the bearish mirrors (shooting star, hanging man, bearish engulfing, tweezer tops, three black crows, three inside down).
- Stops beyond the line / level / pattern plus 0.1 ATR, at least 0.5 ATR, at most 3 ATR. London/New York session only. Live signals also block 30 minutes around high-impact USD news.

## Not implemented
- Reversal chart patterns (head & shoulders, double top/bottom) are taught (lesson 40) but not traded, because every BraveFx version trades with the trend.
- Fundamentals and sentiment cannot be backtested (no news history); news is used only as the live 30-minute filter and in the daily briefing.
- Volume is not available for spot gold from the free data feeds.
- The course's "stop after e.g. 4 losses in a row" is replaced by the app's stricter 2 losses a day.

## Honest notes
On demo (simulated) data five of the six versions made money on both parts (the trend-line bounce lost on training), but demo data says nothing about real gold. Very few trades per version (3-30), so confidence is low. Check the Strategy Lab on your server with real prices and only use a version that made money on the unseen months, on demo first.
