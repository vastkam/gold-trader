// Optional Telegram alerts to your phone. Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env.
// How: talk to @BotFather in Telegram → /newbot → copy the token. Send your bot any message, then open
// https://api.telegram.org/bot<TOKEN>/getUpdates and copy "chat":{"id": ...}.
async function telegram(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch (err) {
    console.warn('[notify] telegram failed:', err.message);
    return false;
  }
}
module.exports = { telegram, enabled: () => !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) };
