import analyze from "../netlify/functions/analyze.mjs";

async function sendTelegramText(text, env) {
  const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text })
  });
  const result = await response.json().catch(() => ({}));
  return { ok: response.ok && result.ok === true, description: result.description || null };
}

async function notifyTelegram(signal, env, ctx) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  if (!["BUY", "SELL"].includes(signal.signal)) return;
  // Smart alert filter: only high-scoring setups with an active AI review and no risk flags.
  if (Number(signal.confidence) < 85) return;
  if (!signal.aiAnalysis || signal.aiAnalysis.status === "unavailable") return;
  if (Array.isArray(signal.aiAnalysis.riskFlags) && signal.aiAnalysis.riskFlags.length) return;
  if (signal.aiAnalysis.decision !== signal.signal) return;

  const cache = caches.default;
  const dedupeUrl = new URL("https://tradepilotpro.workers.dev/api/telegram-dedupe");
  dedupeUrl.search = new URLSearchParams({
    symbol: signal.symbol || "",
    timeframe: signal.timeframe || "",
    side: signal.signal
  }).toString();
  const dedupeRequest = new Request(dedupeUrl.toString());
  if (await cache.match(dedupeRequest)) return;

  const message = [
    `TradePilot PRO — ${signal.signal} signal`,
    `Symbol: ${signal.symbol || "—"}`,
    `Timeframe: ${signal.timeframe || "—"}`,
    `Entry: ${signal.entry ?? "—"}`,
    `Stop Loss: ${signal.stopLoss ?? "—"}`,
    `Take Profits: ${Array.isArray(signal.takeProfits) && signal.takeProfits.length ? signal.takeProfits.join(" / ") : "—"}`,
    `Rule score: ${signal.confidence ?? "—"}% (not a win probability)`,
    `AI review: ${signal.aiAnalysis?.status || "—"}`,
    "Smart alert: high-score setup passed the AI risk review.",
    "Educational only — verify market conditions before trading."
  ].join("\n");

  const send = async () => {
    const result = await sendTelegramText(message, env);
    if (result.ok) {
      await cache.put(dedupeRequest, new Response("sent", {
        headers: { "cache-control": "public, max-age=21600" }
      }));
    }
  };
  if (ctx?.waitUntil) ctx.waitUntil(send());
  else await send();
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/api/diagnostic") {
      return new Response(JSON.stringify({
        worker: "tradepilotpro",
        twelveDataConfigured: Boolean(env.TWELVE_DATA_API_KEY),
        openAIConfigured: Boolean(env.OPENAI_API_KEY),
        telegramConfigured: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID)
      }), {
        headers: { "content-type": "application/json", "cache-control": "no-store" }
      });
    }

    // Sends only a fixed test message to the configured chat; rate-limited to reduce abuse.
    if (url.pathname === "/api/telegram/test") {
      if (request.method !== "GET") {
        return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), { status: 405 });
      }
      if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
        return new Response(JSON.stringify({ ok: false, error: "Telegram bot token or chat ID is missing" }), {
          status: 503, headers: { "content-type": "application/json", "cache-control": "no-store" }
        });
      }
      const rateKey = new Request("https://tradepilotpro.workers.dev/api/telegram-test-rate-limit");
      if (await caches.default.match(rateKey)) {
        return new Response(JSON.stringify({ ok: false, error: "Please wait ten minutes before testing again" }), {
          status: 429, headers: { "content-type": "application/json", "cache-control": "no-store" }
        });
      }
      const result = await sendTelegramText("✅ TradePilot PRO: Telegram connection test successful. Alerts are connected.", env);
      if (result.ok) {
        await caches.default.put(rateKey, new Response("sent", {
          headers: { "cache-control": "public, max-age=600" }
        }));
      }
      return new Response(JSON.stringify(result), {
        status: result.ok ? 200 : 502,
        headers: { "content-type": "application/json", "cache-control": "no-store" }
      });
    }

    if (url.pathname === "/api/analyze") {
      const response = await analyze(request, env, ctx);
      if (response.ok) {
        try {
          const signal = await response.clone().json();
          await notifyTelegram(signal, env, ctx);
        } catch {
          // Keep the analysis response available even if Telegram notification fails.
        }
      }
      return response;
    }
    return env.ASSETS.fetch(request);
  }
};
