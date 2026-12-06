const SYMBOLS = {
  'XAU/USD': 'XAU/USD', 'BTC/USD': 'BTC/USD', 'EUR/USD': 'EUR/USD',
  'GBP/USD': 'GBP/USD', 'USD/JPY': 'USD/JPY', 'AUD/USD': 'AUD/USD',
  'USD/CAD': 'USD/CAD', 'USD/CHF': 'USD/CHF', 'NZD/USD': 'NZD/USD'
};

const mean = a => a.length ? a.reduce((x,y)=>x+y,0)/a.length : 0;
function ema(values, period) {
  if (values.length < period) return null;
  const k=2/(period+1); let v=mean(values.slice(0,period));
  for(let i=period;i<values.length;i++) v=values[i]*k+v*(1-k);
  return v;
}
function rsi(values, period=14) {
  if(values.length<=period) return 50;
  let up=0,down=0;
  for(let i=values.length-period;i<values.length;i++){const d=values[i]-values[i-1]; if(d>0)up+=d;else down-=d;}
  if(down===0)return 100; return 100-100/(1+up/down);
}
function atr(candles, period=14) {
  const trs=[];
  for(let i=1;i<candles.length;i++){const c=candles[i],p=candles[i-1];trs.push(Math.max(c.high-c.low,Math.abs(c.high-p.close),Math.abs(c.low-p.close)));}
  return mean(trs.slice(-period));
}
function macd(values) { const a=ema(values,12),b=ema(values,26); if(a==null||b==null)return 0; return a-b; }
function calc(candles) {
  const closes=candles.map(x=>x.close);
  return {price:closes.at(-1), ema20:ema(closes,20), ema50:ema(closes,50), ema200:ema(closes,200), rsi:rsi(closes), macd:macd(closes), atr:atr(candles)};
}
async function fetchSeries(symbol, interval, outputsize, key) {
  const url=new URL('https://api.twelvedata.com/time_series');
  url.search=new URLSearchParams({symbol,interval,outputsize:String(outputsize),apikey:key,format:'JSON'}).toString();
  const res=await fetch(url); const data=await res.json();
  if(!res.ok || data.status==='error' || !Array.isArray(data.values)) throw new Error(data.message || `Market data error (${res.status})`);
  return data.values.reverse().map(v=>({time:v.datetime,open:+v.open,high:+v.high,low:+v.low,close:+v.close})).filter(c=>[c.open,c.high,c.low,c.close].every(Number.isFinite));
}
function makeSignal(symbol, tf, entry, m15, m30, h1) {
  const trendUp=h1.price>h1.ema200 && h1.ema50>h1.ema200;
  const trendDown=h1.price<h1.ema200 && h1.ema50<h1.ema200;
  const confirmUp=m30.price>m30.ema50 && m30.macd>0;
  const confirmDown=m30.price<m30.ema50 && m30.macd<0;
  const momentumUp=m15.rsi>=52 && m15.rsi<=70 && m15.macd>0 && m15.price>m15.ema20;
  const momentumDown=m15.rsi<=48 && m15.rsi>=30 && m15.macd<0 && m15.price<m15.ema20;
  const volPct=entry.atr/entry.price*100;
  const minVol=symbol==='BTC/USD'?0.04:0.015;
  const maxVol=symbol==='BTC/USD'?2.5:1.5;
  let side='WAIT', score=0, reasons=[];
  if(trendUp){score+=30;reasons.push('H1 bullish trend');} if(trendDown){score+=30;reasons.push('H1 bearish trend');}
  if(confirmUp){score+=25;reasons.push('M30 bullish confirmation');} if(confirmDown){score+=25;reasons.push('M30 bearish confirmation');}
  if(momentumUp){score+=35;reasons.push('M15 bullish momentum');} if(momentumDown){score+=35;reasons.push('M15 bearish momentum');}
  if(volPct>=minVol && volPct<=maxVol){score+=10;reasons.push('Volatility within filter');} else {reasons.push('Volatility filter: wait');}
  if(trendUp&&confirmUp&&momentumUp&&volPct>=minVol&&volPct<=maxVol)side='BUY';
  if(trendDown&&confirmDown&&momentumDown&&volPct>=minVol&&volPct<=maxVol)side='SELL';
  const risk=Math.max(entry.atr*1.5,entry.price*0.0005);
  const sl=side==='BUY'?entry.price-risk:side==='SELL'?entry.price+risk:null;
  const dir=side==='BUY'?1:side==='SELL'?-1:0;
  const targets=dir?[2,3,4].map(r=>entry.price+dir*r*risk):[];
  return {symbol,timeframe:tf,signal:side,confidence:Math.min(95,score),entry:round(entry.price),stopLoss:sl?round(sl):null,takeProfits:targets.map(round),riskReward:'1:2 / 1:3 / 1:4',indicators:{rsi:round(m15.rsi),macd:round(m15.macd),ema20:round(m15.ema20),ema50:round(m30.ema50),ema200:round(h1.ema200),atr:round(entry.atr),atrPercent:round(volPct)},reasons,updatedAt:new Date().toISOString(),disclaimer:'Educational technical-analysis signal only. Not financial advice; no profit guarantee. Verify spread, slippage and news before trading.'};
}
function round(n){return Number(Number(n).toFixed(5));}

async function callReviewer(provider, signal, env = {}) {
  const isGroq = provider === 'groq';
  const apiKey = env[isGroq ? 'GROQ_API_KEY' : 'OPENAI_API_KEY'] || process.env[isGroq ? 'GROQ_API_KEY' : 'OPENAI_API_KEY'] || '';
  if (!apiKey) return { status: 'not_configured', decision: null, reason: 'API key not configured.' };
  const endpoint = isGroq ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://api.openai.com/v1/chat/completions';
  const model = isGroq ? 'llama-3.3-70b-versatile' : 'gpt-4o-mini';
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'You are a cautious market-risk reviewer, not a signal generator. Review only the supplied technical signal and indicator evidence. Never change WAIT into BUY or SELL. You may keep BUY/SELL only if the evidence is coherent; otherwise downgrade to WAIT. Return JSON with decision (BUY, SELL, or WAIT), reason (short string), and riskFlags (array of short strings). Do not invent news, prices, or probabilities. Never promise profit.' },
          { role: 'user', content: JSON.stringify(signal) }
        ]
      })
    });
    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      let providerMessage = '';
      try {
        const parsed = JSON.parse(errorBody);
        providerMessage = parsed?.error?.message || parsed?.message || '';
      } catch {
        providerMessage = errorBody;
      }
      const safeMessage = String(providerMessage || 'No provider error detail').replace(/https?:\\/\\/\\S+/g, '[URL]').slice(0, 180);
      throw new Error(`${provider} API returned ${response.status}: ${safeMessage}`);
    }
    const data = await response.json();
    const raw = data.choices?.[0]?.message?.content;
    if (!raw) throw new Error('Empty AI response');
    const review = JSON.parse(raw);
    const allowed = ['BUY', 'SELL', 'WAIT'];
    let decision = allowed.includes(review.decision) ? review.decision : 'WAIT';
    if (signal.signal === 'WAIT' || (decision !== signal.signal && decision !== 'WAIT')) decision = 'WAIT';
    return {
      status: 'active',
      decision,
      reason: typeof review.reason === 'string' ? review.reason.slice(0, 400) : 'AI review completed.',
      riskFlags: Array.isArray(review.riskFlags) ? review.riskFlags.slice(0, 5).map(x => String(x).slice(0, 120)) : []
    };
  } catch (error) {
    return { status: 'error', decision: null, reason: 'AI review unavailable.', riskFlags: [String(error.message || 'AI review failed').slice(0, 120)] };
  }
}

async function reviewWithAI(signal, env = {}) {
  const [openai, groq] = await Promise.all([
    callReviewer('openai', signal, env),
    callReviewer('groq', signal, env)
  ]);
  const active = [openai, groq].filter(x => x.status === 'active');
  let decision = signal.signal;
  const reasons = [];
  const riskFlags = [];
  for (const review of active) {
    if (review.decision === 'WAIT') decision = 'WAIT';
    if (review.reason) reasons.push(review.reason);
    riskFlags.push(...review.riskFlags);
  }
  if (active.length === 2 && active[0].decision !== active[1].decision) {
    decision = 'WAIT';
    riskFlags.push('AI reviewers disagree');
  }
  if (signal.signal === 'WAIT') decision = 'WAIT';
  return {
    status: active.length === 2 ? 'multi_ai_active' : active.length === 1 ? 'single_ai_active' : 'unavailable',
    decision,
    providers: { openai: openai.status, groq: groq.status },
    reason: reasons.join(' | ') || `No AI review available. OpenAI: ${openai.status}${openai.riskFlags?.length ? ` (${openai.riskFlags.join('; ')})` : ''}. Groq: ${groq.status}${groq.riskFlags?.length ? ` (${groq.riskFlags.join('; ')})` : ''}.`,
    riskFlags: [...new Set(riskFlags)].slice(0, 8)
  };
}
export default async (req, env = {}) => {
  const url=new URL(req.url); const symbol=url.searchParams.get('symbol')||'XAU/USD'; const timeframe=url.searchParams.get('timeframe')||'M15';
  if(!SYMBOLS[symbol]||!['M15','M30','H1'].includes(timeframe))return new Response(JSON.stringify({error:'Invalid symbol or timeframe.'}),{status:400,headers:{'content-type':'application/json'}});
  const key=env.TWELVE_DATA_API_KEY || process.env.TWELVE_DATA_API_KEY || '';
  if(!key)return new Response(JSON.stringify({error:'Market data API is not configured. Add TWELVE_DATA_API_KEY in Cloudflare Worker Variables and Secrets, then redeploy.'}),{status:503,headers:{'content-type':'application/json'}});
  try {
    const [a,b,c]=await Promise.all([fetchSeries(symbol,'15min',260,key),fetchSeries(symbol,'30min',260,key),fetchSeries(symbol,'1h',260,key)]);
    if(a.length<205||b.length<205||c.length<205)throw new Error('Not enough candle history for EMA 200. Try again later.');
    const selected=timeframe==='M15'?a:timeframe==='M30'?b:c;
    const signal=makeSignal(symbol,timeframe,calc(selected),calc(a),calc(b),calc(c));
    signal.aiAnalysis = await reviewWithAI(signal, env);
    if (signal.signal !== 'WAIT' && signal.aiAnalysis.decision === 'WAIT') {
      signal.signal = 'WAIT';
      signal.stopLoss = null;
      signal.takeProfits = [];
      signal.reasons.push('AI risk review downgraded this setup to WAIT');
    }
    return new Response(JSON.stringify(signal),{headers:{'content-type':'application/json','cache-control':'no-store'}});
  } catch(e){return new Response(JSON.stringify({error:e.message||'Unable to analyze market data.'}),{status:502,headers:{'content-type':'application/json'}});}
};
