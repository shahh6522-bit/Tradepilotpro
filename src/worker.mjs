import analyze from "../netlify/functions/analyze.mjs";

async function notifyTelegram(signal, env, ctx) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  if (!["BUY", "SELL"].includes(signal.signal)) return;

  const cache = caches.default;
  const dedupeUrl = new URL("https://tradepilotpro.workers.dev/api/telegram-dedupe");
  dedupeUrl.search = new URLSearchParams({
    symbol: signal.symbol || "",
    timeframe: signal.timeframe || "",
    side: signal.signal,
    entry: String(signal.entry ?? "")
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
    `Confidence: ${signal.confidence ?? "—"}%`,
    "Educational signal only — verify market conditions before trading."
  ].join("\n");

  const send = async () => {
    const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: message })
    });
    if (response.ok) {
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

    // Safe diagnostic: reports only whether secrets are present, never their values.
    if (url.pathname === "/api/diagnostic") {
      return new Response(JSON.stringify({
        worker: "tradepilotpro",
        twelveDataConfigured: Boolean(env.TWELVE_DATA_API_KEY),
        openAIConfigured: Boolean(env.OPENAI_API_KEY),
        telegramConfigured: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID)
      }), {
        headers: {
          "content-type": "application/json",
          "cache-control": "no-store"
        }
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
