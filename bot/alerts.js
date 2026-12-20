// Discord webhook alerts for Veilpay orders.
// A webhook URL is a secret: it is stored per Discord user on the bot
// host, never echoed in replies, and never logged.
import {validateDiscordWebhook} from '../src/lib/features.js';

export function truncateAddress(address){
  if(!/^0x[0-9a-fA-F]{40}$/.test(address||''))return null;
  return address.slice(0,5)+'...'+address.slice(-4);
}

export function maskWebhook(url){
  try{
    const u=new URL(url);
    const id=u.pathname.split('/')[3]||'';
    return `${u.origin}/api/webhooks/${id.slice(0,4)}.../••••`;
  }catch{return '••••';}
}

export function connectedMessage(address){
  const short=truncateAddress(address);
  if(!short)throw new Error('Invalid wallet address');
  return `Veilpay webhook connected. on ${short} wallet Order alerts will appear here.`;
}

export function orderAlertMessage(order){
  const lines=[
    `Veilpay order ${order.status}: ${order.orderId}`,
    order.token?`Token: ${order.token}`:null,
    order.amount?`Amount: ${order.amount}`:null,
    order.txHash?`Tx: https://bscscan.com/tx/${order.txHash}`:null,
    'Private routing via Hinkal on BNB Chain. Recipient details stay private.'
  ].filter(Boolean);
  return lines.join('\n');
}

export async function sendWebhook(fetchFn,url,content){
  if(!validateDiscordWebhook(url))throw new Error('Not a Discord webhook URL');
  const res=await fetchFn(url,{
    method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({content,allowed_mentions:{parse:[]}})
  });
  if(!res.ok)throw new Error(`Discord webhook HTTP ${res.status}`);
  return true;
}
