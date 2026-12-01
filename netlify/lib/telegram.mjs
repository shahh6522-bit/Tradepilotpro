// Shared Telegram Bot API helper used by telegram-test and telegram-alerts.
// The bot token is only ever placed in the request URL and is scrubbed from
// anything returned to callers.

const TELEGRAM_API = 'https://api.telegram.org';
const TIMEOUT_MS = 10000;

// Trim whitespace/newlines and surrounding quotes that often sneak in when
// pasting values into the environment variable UI. Also accept a token that
// was pasted with a leading "bot" prefix.
function clean(value) {
  if (value == null) return '';
  return String(value).trim().replace(/^(['"])(.*)\1$/, '$2').trim();
}

export function getTelegramConfig() {
  const token = clean(process.env.TELEGRAM_BOT_TOKEN).replace(/^bot(?=\d+:)/i, '');
  const chatId = clean(process.env.TELEGRAM_CHAT_ID);
  const missing = [];
  if (!token) missing.push('TELEGRAM_BOT_TOKEN');
  if (!chatId) missing.push('TELEGRAM_CHAT_ID');
  return { token, chatId, missing };
}

export function redact(text, token) {
  let out = String(text ?? '');
  if (token) out = out.split(token).join('[REDACTED]');
  // Catch anything that still looks like a bot token (e.g. a differently formatted copy).
  return out.replace(/\d{5,}:[A-Za-z0-9_-]{30,}/g, '[REDACTED]');
}

function scrub(value, token) {
  return JSON.parse(redact(JSON.stringify(value), token));
}

/**
 * Calls Telegram sendMessage and returns a token-free result:
 * { ok, httpStatus, telegram } where `telegram` is Telegram's own JSON response
 * (or an error description if the request never reached Telegram).
 */
export async function sendTelegramMessage({ token, chatId, text, ...extra }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${TELEGRAM_API}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, ...extra }),
      signal: controller.signal,
    });
    const raw = await res.text();
    let telegram;
    try {
      telegram = JSON.parse(raw);
    } catch {
      telegram = { ok: false, error_code: res.status, description: raw.slice(0, 500) || res.statusText };
    }
    return { ok: res.ok && telegram?.ok === true, httpStatus: res.status, telegram: scrub(telegram, token) };
  } catch (err) {
    const reason = err?.name === 'AbortError'
      ? `Request to Telegram timed out after ${TIMEOUT_MS / 1000}s`
      : `Could not reach Telegram: ${err?.cause?.code || err?.message || 'network error'}`;
    return { ok: false, httpStatus: null, telegram: { ok: false, description: redact(reason, token) } };
  } finally {
    clearTimeout(timer);
  }
}

// Short human-readable hint for the most common Telegram failures.
export function hintFor(result) {
  const code = result?.telegram?.error_code;
  const desc = String(result?.telegram?.description || '').toLowerCase();
  if (code === 401 || code === 404) return 'Telegram rejected the bot token. Copy it again from @BotFather into TELEGRAM_BOT_TOKEN and redeploy.';
  if (desc.includes('chat not found')) return 'Telegram could not find TELEGRAM_CHAT_ID. Send /start to your bot first, then confirm the numeric chat ID (group IDs start with -100).';
  if (code === 403) return 'The bot is not allowed to message this chat. Send /start to the bot (or add it to the group/channel) and try again.';
  if (code === 400) return 'Telegram rejected the request. Check TELEGRAM_CHAT_ID.';
  if (code === 429) return 'Telegram rate limit hit. Wait a moment and try again.';
  if (result?.httpStatus == null) return 'The function could not reach api.telegram.org.';
  return undefined;
}
