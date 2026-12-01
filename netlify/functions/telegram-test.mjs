export default async () => {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return new Response(JSON.stringify({ok:false,error:'Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID.'}), {status:503,headers:{'content-type':'application/json'}});
  const message = '✅ TradePilot PRO connected! Telegram signal alerts are configured.';
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({chat_id:chatId,text:message})
  });
  const data = await res.json();
  return new Response(JSON.stringify({ok:res.ok && data.ok===true,telegram:data.ok?'Test message sent.':(data.description||'Telegram request failed.')}), {status:res.ok?200:502,headers:{'content-type':'application/json'}});
};
