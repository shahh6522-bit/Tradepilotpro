// Hourly alert scan for Gold and Bitcoin. Uses 6 Twelve Data requests per run.
// This is signal-only: it never places trades.
const SYMBOLS = ['XAU/USD','BTC/USD'];
const mean = a => a.length ? a.reduce((x,y)=>x+y,0)/a.length : 0;
function ema(v,p){if(v.length<p)return null;const k=2/(p+1);let x=mean(v.slice(0,p));for(let i=p;i<v.length;i++)x=v[i]*k+x*(1-k);return x;}
function rsi(v,p=14){if(v.length<=p)return 50;let up=0,dn=0;for(let i=v.length-p;i<v.length;i++){const d=v[i]-v[i-1];if(d>0)up+=d;else dn-=d;}return dn===0?100:100-100/(1+up/dn);}
function atr(c,p=14){const t=[];for(let i=1;i<c.length;i++){const a=c[i],b=c[i-1];t.push(Math.max(a.high-a.low,Math.abs(a.high-b.close),Math.abs(a.low-b.close)));}return mean(t.slice(-p));}
async function series(symbol,interval,key){const u=new URL('https://api.twelvedata.com/time_series');u.search=new URLSearchParams({symbol,interval,outputsize:'220',apikey:key,format:'JSON'});const r=await fetch(u);const d=await r.json();if(!r.ok||d.status==='error'||!Array.isArray(d.values))throw new Error(d.message||'Market data error');return d.values.reverse().map(x=>({time:x.datetime,high:+x.high,low:+x.low,close:+x.close}));}
function analyze(symbol,m15,m30,h1){const p=m15.at(-1).close,cl=m15.map(x=>x.close),cl30=m30.map(x=>x.close),cl1=h1.map(x=>x.close);const e20=ema(cl,20),e50_30=ema(cl30,50),e50_1=ema(cl1,50),e200=ema(cl1,200),mom=rsi(cl),m=ema(cl,12)-ema(cl,26),a=atr(m15),vp=a/p*100;const up=p>e200&&e50_1>e200&&m30.at(-1).close>e50_30&&mom>=52&&mom<=70&&m>0&&p>e20;const down=p<e200&&e50_1<e200&&m30.at(-1).close<e50_30&&mom<=48&&mom>=30&&m<0&&p<e20;const max=symbol==='BTC/USD'?2.5:1.5,min=symbol==='BTC/USD'?.04:.015;const side=vp>=min&&vp<=max?(up?'BUY':down?'SELL':'WAIT'):'WAIT';const risk=Math.max(a*1.5,p*.0005),dir=side==='BUY'?1:side==='SELL'?-1:0;return {symbol,side,price:p,sl:dir?p-dir*risk:null,tps:dir?[2,3,4].map(x=>p+dir*risk*x):[],rsi:mom,time:m15.at(-1).time};}
export default async () => {
 const key=process.env.TWELVE_DATA_API_KEY,token=process.env.TELEGRAM_BOT_TOKEN,chat=process.env.TELEGRAM_CHAT_ID;
 if(!key||!token||!chat)return new Response('TradePilot alert scan: missing required environment variables.',{status:503});
 const results=[];
 for(const symbol of SYMBOLS){
  try{
   const [a,b,c]=await Promise.all([series(symbol,'15min',key),series(symbol,'30min',key),series(symbol,'1h',key)]);
   if(a.length<205||b.length<60||c.length<205)continue;
   const s=analyze(symbol,a,b,c);results.push({symbol,signal:s.side});
   if(s.side==='WAIT')continue;
   const fmt=n=>Number(n).toFixed(symbol==='BTC/USD'?2:3);
   const text=`🚨 TRADEPILOT PRO — ${s.side}\n${s.symbol} | M15\nEntry: ${fmt(s.price)}\nStop Loss: ${fmt(s.sl)}\nTP1: ${fmt(s.tps[0])}\nTP2: ${fmt(s.tps[1])}\nTP3: ${fmt(s.tps[2])}\nRSI: ${s.rsi.toFixed(1)}\nCandle: ${s.time}\n\nTechnical signal only — verify before trading. No profit guarantee.`;
   const sent=await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chat,text})});
   if(!sent.ok){const err=await sent.text();throw new Error(`Telegram send failed: ${err.slice(0,200)}`);}
  }catch(e){results.push({symbol,error:e.message});}
 }
 return new Response(JSON.stringify({ok:true,results}),{headers:{'content-type':'application/json'}});
};
