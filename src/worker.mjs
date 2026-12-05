import analyze from "../netlify/functions/analyze.mjs";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/analyze") {
      return analyze(request, env, ctx);
    }
    return env.ASSETS.fetch(request);
  }
};
