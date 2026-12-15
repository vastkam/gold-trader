// High-impact news filter. Gold can jump $20-40 in seconds on US news (NFP, CPI, FOMC), stops get skipped
// and spreads widen, so no new trades from NEWS_MINUTES_BEFORE minutes before to NEWS_MINUTES_AFTER after
// a high-impact USD event. Source: the free Forex Factory weekly calendar JSON (no key). If it cannot be
// reached the filter says so and lets signals through; the MT5 robot also checks MT5's own calendar.
const URL = process.env.NEWS_CALENDAR_URL || 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
const BEFORE = Number(process.env.NEWS_MINUTES_BEFORE || 30) * 60;
const AFTER = Number(process.env.NEWS_MINUTES_AFTER || 30) * 60;
const CURRENCIES = (process.env.NEWS_CURRENCIES || 'USD').split(',').map((s) => s.trim().toUpperCase());

const state = { events: [], fetchedAt: 0, ok: false, error: null };

function parse(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((e) => ({
      title: String(e.title || e.event || ''),
      currency: String(e.country || e.currency || '').toUpperCase(),
      impact: String(e.impact || '').toLowerCase(),
      time: Math.floor(new Date(e.date || e.time).getTime() / 1000),
    }))
    .filter((e) => e.title && Number.isFinite(e.time) && e.impact === 'high' && CURRENCIES.includes(e.currency))
    .sort((a, b) => a.time - b.time);
}

async function refresh(force = false) {
  if (process.env.NEWS_FILTER === 'off') return state;
  if (!force && Date.now() - state.fetchedAt < 3600e3) return state;
  state.fetchedAt = Date.now();
  try {
    const r = await fetch(URL, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'gold-coach/1.0' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    state.events = parse(await r.json());
    state.ok = true; state.error = null;
  } catch (e) {
    state.ok = false; state.error = e.message;
    state.fetchedAt = Date.now() - 3600e3 + 600e3; // retry in 10 minutes
  }
  return state;
}

// Status at time `now` (unix seconds).
function check(now = Math.floor(Date.now() / 1000)) {
  if (process.env.NEWS_FILTER === 'off') return { enabled: false, blocked: false, available: true, detail: 'News filter switched off (NEWS_FILTER=off)' };
  const hit = state.events.find((e) => now >= e.time - BEFORE && now <= e.time + AFTER);
  const next = state.events.find((e) => e.time > now);
  const cat = (t) => new Date((t + 7200) * 1000).toISOString().replace('T', ' ').slice(5, 16);
  if (hit) return { enabled: true, blocked: true, available: true, event: hit, next, detail: `${hit.currency} ${hit.title} at ${cat(hit.time)} CAT: no new trades from ${BEFORE / 60} min before to ${AFTER / 60} min after` };
  if (!state.ok) return { enabled: true, blocked: false, available: false, detail: 'News calendar not reachable right now. Check forexfactory.com yourself before entering.' };
  return { enabled: true, blocked: false, available: true, next, detail: next ? `Next high-impact ${next.currency} news: ${next.title}, ${cat(next.time)} CAT` : 'No more high-impact USD news this week' };
}

module.exports = { refresh, check, parse, _state: state };
