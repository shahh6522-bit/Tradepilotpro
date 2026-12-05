import analyze from "../netlify/functions/analyze.mjs";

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
      return analyze(request, env, ctx);
    }
    return env.ASSETS.fetch(request);
  }
};
