// Sends a one-off test message to the configured Telegram chat and returns
// Telegram's actual sendMessage response. The bot token is never returned.
import { getTelegramConfig, sendTelegramMessage, hintFor } from '../lib/telegram.mjs';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

export default async (req) => {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return json({ ok: false, error: 'Method not allowed. Use GET or POST.' }, 405);
  }

  const { token, chatId, missing } = getTelegramConfig();
  if (missing.length) {
    return json({
      ok: false,
      error: `Missing environment variable(s): ${missing.join(', ')}. Add them in Netlify and redeploy.`,
    }, 503);
  }

  const text = `✅ TradePilot PRO connected!\nTelegram signal alerts are configured.\nTest sent at ${new Date().toISOString()}`;
  const result = await sendTelegramMessage({ token, chatId, text });

  const body = {
    ok: result.ok,
    message: result.ok ? 'Test message sent to Telegram.' : 'Telegram sendMessage failed.',
    telegramHttpStatus: result.httpStatus,
    telegram: result.telegram,
  };
  const hint = result.ok ? undefined : hintFor(result);
  if (hint) body.hint = hint;

  return json(body, result.ok ? 200 : 502);
};
