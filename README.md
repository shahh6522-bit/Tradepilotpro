# TradePilot PRO
A fresh Netlify Functions + static dashboard project for technical-analysis signals only.

## Deploy
1. Push this folder to a new GitHub repository (mobile browser is fine).
2. In Netlify choose Add new site > Import an existing project and connect that repository.
3. Set environment variable `TWELVE_DATA_API_KEY` in Site configuration > Environment variables.
4. Redeploy. Do not put the API key in public HTML or commit it to GitHub.
5. Open the deployed site and tap Analyze Market.

## Included
- XAU/USD, BTC/USD and major FX pairs.
- M15/M30/H1 display selection.
- H1 EMA trend filter, M30 confirmation, M15 RSI/MACD/EMA momentum, ATR volatility gate.
- ATR-derived stop and 2R/3R/4R targets.

## Important limitations
This is a rule-based technical signal engine, not a trained AI model. The timeframe selector labels the requested view; the engine uses M15/M30/H1 confirmations for every signal. The confidence number is a rule score, not a calibrated probability. No historical backtest or verified performance claims are included yet. Paper-trade and backtest before live use. Twelve Data plan limits and instrument availability apply.

## Telegram alerts
Set these additional Netlify environment variables on the NEW TradePilot site:
- `TELEGRAM_BOT_TOKEN` — token from Telegram's official @BotFather
- `TELEGRAM_CHAT_ID` — your personal chat ID (send `/start` to your bot first)

After redeploying, open `/.netlify/functions/telegram-test` once to receive a connection test. The scheduled function `telegram-alerts` checks XAU/USD and BTC/USD hourly and sends a Telegram message when a BUY or SELL setup is detected. It is signal-only, does not execute trades, and is not a profit guarantee. This initial scheduled alert version does not yet include persistent duplicate-alert suppression.
