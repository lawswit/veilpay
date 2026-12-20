// Veilpay feature logic: simulation, receipts, quorum, schedule, history,
// merchant checkout, tax proof, webhook validation, encrypted batch.
import {validateBatch,batchTotal,budgetGuard,privacyReport} from './payroll.js';

export function simulateBatch(recipients,{cap=100,token='USDT',bnbUsd=0}={}){
  const errors=validateBatch(recipients);
  const total=batchTotal(recipients);
  const guard=budgetGuard(recipients,cap);
  const isBnb=/BNB/.test(token);
  const usd=isBnb?total*bnbUsd:total;
  const warnings=[];
  if(!guard.withinCap)warnings.push('Total exceeds budget cap');
  if(usd>0&&usd<0.01)warnings.push('Below $0.01 minimum');
  if(recipients.length===1)warnings.push('Single recipient: privacy set is smallest');
  return {ok:errors.length===0&&guard.withinCap,errors,warnings,total,token,
    usdValue:Math.round(usd*10000)/10000,headroom:guard.headroom,
    allowanceNeeded:token==='BNB'?0:total,
    steps:['Sign Hinkal session',token==='BNB'?'No token approval needed':'Approve exact allowance if short',
      'Confirm one private deposit','Recipients withdraw privately'],
    privacy:privacyReport(recipients),
    perRecipient:recipients.map(r=>({name:r.name,amount:Number(r.amount||0),
      share:total?Math.round(Number(r.amount||0)/total*10000)/100:0}))};
}

function fnv(str){let h=0x811c9dc5;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0;}
  return h.toString(16).padStart(8,'0');}

export function privateReceipts(recipients,{token='USDT',orderId='',time=new Date().toISOString()}={}){
  // One receipt per recipient: proves only that recipient's payment,
  // reveals nothing about other recipients or the treasury total.
  return recipients.map((r,i)=>{
    const core={type:'veilpay-private-receipt',version:1,recipient:r.name,
      address:r.address,amount:Number(r.amount||0),token,chain:'BNB Chain mainnet (56)',
      orderId:orderId||null,issuedAt:time};
    return {...core,receiptId:'vp-'+fnv(JSON.stringify(core)+i),
      note:'Selective disclosure: this receipt covers one recipient only.'};
  });
}

export function quorumStatus(approvals,required){
  const unique=[...new Set((approvals||[]).map(a=>(a.address||a).toLowerCase()))];
  const req=Math.max(1,Number(required)||1);
  return {approved:unique.length,required:req,met:unique.length>=req,
    remaining:Math.max(0,req-unique.length),approvers:unique};
}

export function nextSchedule(fromIso,frequency){
  const d=new Date(fromIso||Date.now());
  if(frequency==='weekly')d.setDate(d.getDate()+7);
  else if(frequency==='monthly')d.setMonth(d.getMonth()+1);
  else return null;
  return d.toISOString();
}
export function scheduleDue(schedule,now=new Date()){
  if(!schedule?.nextRun)return false;
  return new Date(schedule.nextRun)<=now;
}

export function filterHistory(orders,token){
  const list=Array.isArray(orders)?orders:[];
  return token?list.filter(o=>(o.token||'')===token):list;
}
export function historyStats(orders){
  const stats={count:0,byToken:{}};
  for(const o of orders||[]){stats.count++;
    const t=o.token||'USDT';
    stats.byToken[t]=stats.byToken[t]||{count:0,total:0};
    stats.byToken[t].count++;stats.byToken[t].total+=Number(o.total||0);}
  return stats;
}

export function merchantCheckoutLink(origin,pathname,{amount,token,merchant=''}={}){
  const q=new URLSearchParams({pay:String(amount),token});
  if(merchant)q.set('merchant',merchant);
  return `${origin}${pathname}?${q}`;
}
export function parseMerchantParams(search){
  const q=new URLSearchParams(search||'');
  if(!q.has('pay'))return null;
  return {amount:Number(q.get('pay')),token:q.get('token')||'',merchant:q.get('merchant')||''};
}

export function taxProof(recipients,{token='USDT',time=new Date().toISOString()}={}){
  const rows=recipients.map(r=>({name:r.name,amount:Number(r.amount||0),token}));
  const core={type:'veilpay-tax-proof',generatedAt:time,chain:'BNB Chain mainnet (56)',
    token,total:batchTotal(recipients),recipientCount:recipients.length,rows,
    note:'Recipient addresses withheld; amounts disclosed for tax records.'};
  return {...core,proofId:'vp-tax-'+fnv(JSON.stringify(core))};
}

export function validateDiscordWebhook(url){
  try{const u=new URL(url);
    return u.protocol==='https:'&&/(^|\.)discord(app)?\.com$/.test(u.hostname)
      &&u.pathname.startsWith('/api/webhooks/');
  }catch{return false;}
}

// Discord alerts are bound to one wallet: the config lives under a
// per-address key, only that connected wallet can load/edit it, and a
// different wallet never sees another wallet's webhook.
export function webhookStorageKey(address){
  if(!/^0x[0-9a-fA-F]{40}$/.test(address||''))return null;
  return 'veilpayWebhook:'+address.toLowerCase();
}
export function loadWalletWebhook(storage,address){
  const key=webhookStorageKey(address);
  if(!key)return '';
  return storage.getItem(key)||'';
}
export function saveWalletWebhook(storage,address,url){
  const key=webhookStorageKey(address);
  if(!key)throw new Error('Connect the wallet that owns these alerts first');
  const value=String(url||'').trim();
  if(!value){storage.removeItem(key);return '';}
  if(!validateDiscordWebhook(value))throw new Error('Not a Discord webhook URL');
  storage.setItem(key,value);
  return value;
}

const b64=buf=>btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function deriveKey(password,salt){
  const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:150000,hash:'SHA-256'},
    base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function encryptBatch(recipients,password){
  if(!password||password.length<8)throw new Error('Password must be at least 8 characters');
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await deriveKey(password,salt);
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,
    new TextEncoder().encode(JSON.stringify(recipients)));
  return JSON.stringify({type:'veilpay-encrypted-batch',version:1,kdf:'PBKDF2-SHA256-150k',
    salt:b64(salt),iv:b64(iv),cipher:b64(new Uint8Array(cipher))},null,2);
}
export async function decryptBatch(json,password){
  const data=typeof json==='string'?JSON.parse(json):json;
  if(data.type!=='veilpay-encrypted-batch')throw new Error('Not a Veilpay encrypted batch');
  const key=await deriveKey(password,unb64(data.salt));
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(data.iv)},key,unb64(data.cipher));
  return JSON.parse(new TextDecoder().decode(plain));
}
