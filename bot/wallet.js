// Bot wallet: generate / import / export / balance / send on BNB Chain.
// Simple for the user, strict underneath:
// - No user password column (asdf request): key is stored ONLY as
//   AES-256-GCM ciphertext under a server secret (env
//   VEILPAY_BOT_SECRET, else bot/.bot-secret chmod 600, gitignored).
//   Plaintext key never touches disk/log.
// - Legacy wallets encrypted with a user password still unlock when a
//   password is passed programmatically, then migrate to server secret.
// - Export shows the key once, ephemeral, after typing EXPORT.
// - Warning shown to users: a Discord bot wallet is a hot wallet.
//   Keep small funds here, main funds in your own wallet app.
import {createCipheriv,createDecipheriv,randomBytes,scryptSync} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {addressFromKey,formatUnits,generatePrivateKey,parsePrivateKey,parseUnits,signLegacyTx} from './evm.js';
import {BSC_RPC} from './orders.js';
import {PRESET_TOKENS,presetToken,resolveToken,fetchTokenMeta,balanceOfData,isCustomTokenInput} from './tokens.js';
export {PRESET_TOKENS,fetchTokenMeta,resolveToken} from './tokens.js';

export const USDT='0x55d398326f99059fF775485246999027B3197955';
const ADDRESS=/^0x[0-9a-fA-F]{40}$/;

function encryptKey(k,password){
 const salt=randomBytes(16),iv=randomBytes(12);
 const key=scryptSync(password,salt,32);
 const cipher=createCipheriv('aes-256-gcm',key,iv);
 const data=Buffer.concat([cipher.update(k.toString(16).padStart(64,'0'),'utf8'),cipher.final()]);
 return {salt:salt.toString('hex'),iv:iv.toString('hex'),
  tag:cipher.getAuthTag().toString('hex'),data:data.toString('hex')};
}
function decryptKey(record,password){
 try{
  const key=scryptSync(password,Buffer.from(record.salt,'hex'),32);
  const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(record.iv,'hex'));
  decipher.setAuthTag(Buffer.from(record.tag,'hex'));
  const text=Buffer.concat([decipher.update(Buffer.from(record.data,'hex')),decipher.final()]).toString('utf8');
  return parsePrivateKey(text);
 }catch{throw new Error('Wrong password.');}
}
let cachedSecret=null;
function serverSecret(){
 if(process.env.VEILPAY_BOT_SECRET)return process.env.VEILPAY_BOT_SECRET;
 if(cachedSecret)return cachedSecret;
 const file=new URL('./.bot-secret',import.meta.url).pathname;
 try{
  if(existsSync(file))cachedSecret=readFileSync(file,'utf8').trim();
  if(!cachedSecret){
   cachedSecret=randomBytes(32).toString('hex');
   writeFileSync(file,cachedSecret,{mode:0o600});
  }
 }catch{cachedSecret=cachedSecret||'veilpay-dev-secret-change-me';}
 return cachedSecret;
}
// Unlock active wallet: server secret first; legacy password wallets
// migrate to the server secret after a correct password is supplied.
export function unlockWallet(store,userId,w,password){
 try{return decryptKey(w.enc,serverSecret());}catch{}
 if(password){
  const k=decryptKey(w.enc,password);
  w.enc=encryptKey(k,serverSecret());
  if(store.replaceWallet)store.replaceWallet(userId,w);
  return k;
 }
 throw new Error('This wallet was created with a password. Import the key again (no password now) or export it from the old flow first.');
}
async function rpc(fetchFn,method,params){
 const res=await fetchFn(BSC_RPC,{method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
 if(!res.ok)throw new Error(`BNB Chain RPC HTTP ${res.status}`);
 const j=await res.json();
 if(j.error)throw new Error(j.error.message||'BNB Chain RPC error');
 return j.result;
}
export async function balances(fetchFn,address){
 const erc=PRESET_TOKENS.filter(t=>!t.native);
 const [bnb,...raw]=await Promise.all([
  rpc(fetchFn,'eth_getBalance',[address,'latest']),
  ...erc.map(t=>rpc(fetchFn,'eth_call',[{to:t.address,data:balanceOfData(address)},'latest']))
 ]);
 const out={bnb:BigInt(bnb)};
 erc.forEach((t,i)=>{out[t.symbol.toLowerCase()]=BigInt(raw[i]||'0x0');});
 return out;
}
async function customBalanceLines(store,userId,fetchFn,address){
 if(!store||!userId||!store.listCustomTokens)return [];
 const lines=[];
 for(const t of store.listCustomTokens(userId)){
  try{
   const meta=await fetchTokenMeta(fetchFn,t.address,address);
   if(store.addCustomToken)store.addCustomToken(userId,
    {symbol:meta.symbol,name:meta.name,address:meta.address,decimals:meta.decimals});
   lines.push(`🪙 ${meta.symbol}: ${formatUnits(meta.balance,meta.decimals)} (${meta.name})`);
  }catch{lines.push(`🪙 ${t.symbol}: balance unavailable`);}
 }
 return lines;
}
async function bnbPrice(fetchFn){
 try{
  const j=await fetchFn('https://api.binance.com/api/v3/ticker/price?symbol=BNBUSDT').then(r=>r.json());
  const v=Number(j.price);return v>0?v:null;
 }catch{return null;}
}
function balanceText(address,b,price,customLines=[]){
 const empty=PRESET_TOKENS.every(t=>b[t.symbol.toLowerCase()]===0n);
 const usd=price?Number(formatUnits(b.bnb))*price+Number(formatUnits(b.wbnb||0n))*price
  +Number(formatUnits(b.usdt))+Number(formatUnits(b.usdc||0n)):null;
 const lines=PRESET_TOKENS.map(t=>{
  const v=b[t.symbol.toLowerCase()]||0n;
  const extra=t.symbol==='BNB'&&price?` (~$${(Number(formatUnits(v))*price).toFixed(2)})`:'';
  return `${t.icon} ${t.symbol}: ${formatUnits(v,t.decimals)}${extra}`;
 });
 return `Wallet: \`${address}\`\n`+lines.join('\n')+
  (customLines.length?'\n'+customLines.join('\n'):'')+
  (usd!==null?`\n💰 Total: ~$${usd.toFixed(2)} USD`:'')+
  (empty?`\n\nNew wallet, balance 0. Fund it first: send a little BNB (for gas) to the address above on BNB Chain, then tap Balance.`:'');
}
async function fullBalanceText(fetchFn,address,store,userId){
 const [b,price,custom]=await Promise.all([balances(fetchFn,address),
  bnbPrice(fetchFn),customBalanceLines(store,userId,fetchFn,address)]);
 return balanceText(address,b,price,custom);
}
export async function handleWalletAddToken(store,userId,{contract},fetchFn=fetch){
 const w=store.getWallet(userId);
 if(!w)return {ok:false,message:'No wallet yet. Tap Generate or Import.'};
 let meta;
 try{meta=await fetchTokenMeta(fetchFn,contract,w.address);}
 catch(e){return {ok:false,message:e.message};}
 store.addCustomToken(userId,{symbol:meta.symbol,name:meta.name,
  address:meta.address,decimals:meta.decimals});
 return {ok:true,token:meta,message:
  `Token detected and saved.\n🪙 ${meta.symbol} (${meta.name})\n`+
  `Contract: \`${meta.address}\`\nDecimals: ${meta.decimals}\n`+
  `Balance: ${formatUnits(meta.balance,meta.decimals)} ${meta.symbol}\n`+
  `Now it shows in Balance and can be used in Send/Pay by symbol or contract.`};
}
function saveWallet(store,userId,k,name){
 const address=addressFromKey(k);
 store.setWallet(userId,{name:name||`Wallet ${store.listWallets(userId).length+1}`,address,enc:encryptKey(k,serverSecret()),createdAt:new Date().toISOString()});
 return address;
}

export async function handleWalletGenerate(store,userId,{name}={},fetchFn=fetch){
 const address=saveWallet(store,userId,generatePrivateKey(),name);
 let text=`New wallet created.\nWallet: \`${address}\``;
 try{text=await fullBalanceText(fetchFn,address,store,userId);}catch{}
 return {ok:true,address,message:text+'\nExport the key and back it up offline.'};
}
export async function handleWalletImport(store,userId,{key,name},fetchFn=fetch){
 let k;
 try{k=parsePrivateKey(key);}
 catch{return {ok:false,message:'Private key not valid. Paste the 64-character hex key (0x...), not a seed phrase or address.'};}
 const address=saveWallet(store,userId,k,name);
 let text=`Wallet imported.\nWallet: \`${address}\``;
 try{text=await fullBalanceText(fetchFn,address,store,userId);}catch{}
 return {ok:true,address,message:text};
}
export async function handleWalletBalance(store,userId,fetchFn=fetch){
 const w=store.getWallet(userId);
 if(!w)return {ok:false,message:'No wallet yet. Tap Generate or Import.'};
 return {ok:true,address:w.address,message:await fullBalanceText(fetchFn,w.address,store,userId)};
}
export function handleWalletExport(store,userId,{password,confirm}={}){
 const w=store.getWallet(userId);
 if(!w)return {ok:false,message:'No wallet yet. Tap Generate or Import.'};
 if(confirm!==undefined&&String(confirm).trim().toUpperCase()!=='EXPORT')
  return {ok:false,message:'Type EXPORT to show your key.'};
 const k=unlockWallet(store,userId,w,password);
 return {ok:true,message:`Your private key (only you see this, save it offline, never share):\n||0x${k.toString(16).padStart(64,'0')}||\nWallet: \`${w.address}\``};
}
export function handleWalletDelete(store,userId,{password,confirm}={}){
 const w=store.getWallet(userId);
 if(!w)return {ok:false,message:'No wallet yet.'};
 if(confirm!==undefined&&String(confirm).trim().toUpperCase()!=='DELETE')
  return {ok:false,message:'Type DELETE to remove this wallet.'};
 try{unlockWallet(store,userId,w,password);}catch{}
 store.clearWallet(userId);
 return {ok:true,message:'Wallet deleted from the bot. Funds stay on-chain; only your exported key can reach them now.'};
}
export async function handleWalletSend(store,userId,{token,to,amount,password},fetchFn=fetch){
 const w=store.getWallet(userId);
 if(!w)return {ok:false,message:'No wallet yet. Tap Generate or Import.'};
 if(!ADDRESS.test(to||''))return {ok:false,message:'Recipient must be a 0x address.'};
 const w0=w;
 let meta;
 try{meta=await resolveToken(fetchFn,token||'BNB',w0.address);}
 catch(e){return {ok:false,message:e.message};}
 const symbol=meta.symbol;
 if(meta.custom&&store.addCustomToken)store.addCustomToken(userId,
  {symbol:meta.symbol,name:meta.name,address:meta.address,decimals:meta.decimals});
 let value;
 try{value=parseUnits(amount,meta.decimals);}
 catch(e){return {ok:false,message:e.message};}
 const settings=store.getSettings(userId);
 if(settings.whitelist?.length&&!settings.whitelist.includes(to.toLowerCase()))
  return {ok:false,message:'Recipient not in whitelist. Add it in Settings first.'};
 if(settings.dailyLimit){
  const today=new Date().toISOString().slice(0,10);
  const spent=store.listHistory(userId).filter(h=>h.at?.startsWith(today)&&h.token===symbol)
   .reduce((sum,h)=>sum+parseUnits(h.amount,meta.decimals),0n);
  if(spent+value>parseUnits(settings.dailyLimit,meta.decimals))
   return {ok:false,message:`Daily limit ${settings.dailyLimit} ${symbol} would be exceeded.`};
 }
 const k=unlockWallet(store,userId,w,password);
 const b=await balances(fetchFn,w.address);
 const have=meta.native?b.bnb:(meta.balance!==undefined?meta.balance:b[symbol.toLowerCase()]||0n);
 const detected=meta.custom?`Detected ${meta.symbol} (${meta.name}), decimals ${meta.decimals}, balance ${formatUnits(have,meta.decimals)}.\n`:'';
 if(have<value)return {ok:false,message:detected+`Not enough ${symbol}. You have ${formatUnits(have,meta.decimals)} ${symbol}. Fund the wallet first.\n`+balanceText(w.address,b)};
 if(b.bnb===0n)return {ok:false,message:'No BNB for gas. Fund a little BNB first.\n'+balanceText(w.address,b)};
 const data=meta.native?'0x'
  :'0xa9059cbb'+to.slice(2).toLowerCase().padStart(64,'0')+value.toString(16).padStart(64,'0');
 const tx={from:w.address,to:meta.native?to:meta.address,
  value:'0x'+(meta.native?value:0n).toString(16),data};
 const [nonce,gasPrice,gas]=await Promise.all([
  rpc(fetchFn,'eth_getTransactionCount',[w.address,'pending']),
  rpc(fetchFn,'eth_gasPrice',[]),
  rpc(fetchFn,'eth_estimateGas',[tx])
 ]);
 if(meta.native&&value+BigInt(gas)*BigInt(gasPrice)>b.bnb)
  return {ok:false,message:`Not enough BNB for amount + gas. You have ${formatUnits(b.bnb)} BNB.`};
 const raw=signLegacyTx(k,{nonce,gasPrice,gasLimit:gas,to:tx.to,
  value:meta.native?value:0n,data});
 const hash=await rpc(fetchFn,'eth_sendRawTransaction',[raw]);
 store.addHistory(userId,{type:'send',token:symbol,tokenAddress:meta.address,
  amount:formatUnits(value,meta.decimals),to,hash,at:new Date().toISOString()});
 return {ok:true,hash,token:symbol,message:detected+
  `Sent ${formatUnits(value,meta.decimals)} ${symbol} to \`${to}\`.\nTx: [View on BscScan](https://bscscan.com/tx/${hash})`};
}
export function walletHelp(){
 return 'Tap a button:\nGenerate = new wallet\nImport = your private key\nBalance = BNB, USDT, USDC, WBNB + custom\nSend = BNB/USDT/USDC/WBNB or custom contract\nAdd token = paste contract, bot detects name/balance\nExport = show private key\nDelete = remove from bot\n\nHot wallet: keep small funds here. No password needed.';
}
// Legacy helpers kept for existing tests/app copy.
export function linkChallenge(discordUserId,nonce){
 return `Link Veilpay wallet\nDiscord user: ${discordUserId}\nNonce: ${nonce}`;
}
export function validateLinkedWallet({address,signature}){
 return /^0x[0-9a-fA-F]{40}$/.test(address||'')&&/^0x[0-9a-fA-F]{130}$/.test(signature||'');
}
export function walletOptions(){
 return [
  {id:'generate',label:'Generate wallet',detail:'New wallet in the bot, no password needed. Fund it first.'},
  {id:'import',label:'Import wallet',detail:'Import a private key in a private modal. Key stored encrypted only.'},
  {id:'send',label:'Send',detail:'Send BNB, USDT, USDC, WBNB, or a custom token.'}];
}
export const NEVER=[
 'Never share your private key',
 'Hot wallet: keep small funds in the bot',
 'Wallet replies are ephemeral'];

// --- Extra tools: batch, QR, history, gas, settings, backup, swap,
// price alert, schedule, multi-wallet. All simple, all ephemeral. ---
export function handleWalletList(store,userId){
 const list=store.listWallets(userId),active=store.getWallet(userId);
 if(!list.length)return {ok:false,message:'No wallet yet. Tap Generate or Import.'};
 return {ok:true,message:list.map((w,i)=>`${w.address===active.address?'▶':'·'} ${i+1}. ${w.name||'Wallet'} \`${w.address}\``).join('\n')+'\nSwitch: tap Switch, type the number.'};
}
export function handleWalletSwitch(store,userId,{number}){
 const index=parseInt(number,10)-1;
 if(!store.setActiveWallet(userId,index))return {ok:false,message:'Wallet number not found.'};
 const w=store.getWallet(userId);
 return {ok:true,message:`Active: ${w.name||'Wallet'} \`${w.address}\``};
}
export function handleWalletReceive(store,userId){
 const w=store.getWallet(userId);
 if(!w)return {ok:false,message:'No wallet yet. Tap Generate or Import.'};
 return {ok:true,address:w.address,
  image:'https://api.qrserver.com/v1/create-qr-code/?size=300x300&data='+encodeURIComponent(w.address),
  message:`Receive BNB, USDT, USDC, WBNB, or custom tokens on BNB Chain:\n\`${w.address}\`\nScan the QR or copy the address.`};
}
export function handleWalletHistory(store,userId){
 const list=store.listHistory(userId);
 if(!list.length)return {ok:true,message:'No transactions yet.'};
 return {ok:true,message:list.slice(0,10).map(h=>
  `${h.at?.slice(0,10)} ${h.type} ${h.amount} ${h.token} → [View on BscScan](https://bscscan.com/tx/${h.hash})`).join('\n')};
}
export async function handleGas(fetchFn=fetch){
 const [gas,price]=await Promise.all([
  rpc(fetchFn,'eth_gasPrice',[]),
  fetchFn('https://api.binance.com/api/v3/ticker/price?symbol=BNBUSDT')
   .then(r=>r.json()).then(j=>Number(j.price)).catch(()=>null)
 ]);
 const gwei=Number(BigInt(gas))/1e9;
 const simple=21000*Number(BigInt(gas))/1e18;
 return {ok:true,message:`Gas: ${gwei.toFixed(2)} gwei\nSimple transfer fee: ~${simple.toFixed(6)} BNB`+
  (price?`\nBNB price: $${price.toFixed(2)}\nFee in USD: ~$${(simple*price).toFixed(4)}`:'')};
}
export function handleWalletSettings(store,userId,{whitelist,dailyLimit}){
 const list=String(whitelist||'').split(/[\s,;]+/).map(s=>s.trim().toLowerCase()).filter(Boolean);
 for(const a of list)if(!ADDRESS.test(a))return {ok:false,message:`Bad whitelist address: ${a}`};
 const limit=dailyLimit?String(dailyLimit).trim():null;
 if(limit)parseUnits(limit);
 store.setSettings(userId,{whitelist:list,dailyLimit:limit});
 return {ok:true,message:`Saved.\nWhitelist: ${list.length?list.join(', '):'off (any address)'}\nDaily limit: ${limit?limit+' per token':'off'}`};
}
export function handleWalletBackup(store,userId,{password,confirm}={}){
 if(confirm!==undefined&&String(confirm).trim().toUpperCase()!=='BACKUP')
  return {ok:false,message:'Type BACKUP to show backup.'};
 const w=store.getWallet(userId);
 if(!w)return {ok:false,message:'No wallet yet.'};
 unlockWallet(store,userId,w,password);
 return {ok:true,message:'Encrypted backup (save offline; restore it in this bot):\n```json\n'+
  JSON.stringify({veilpayBackup:1,name:w.name,address:w.address,enc:w.enc})+'\n```'};
}
export function handleWalletRestore(store,userId,{backup,password}){
 let parsed;
 try{parsed=JSON.parse(backup);}catch{return {ok:false,message:'Backup is not valid JSON.'};}
 if(!parsed.enc||!ADDRESS.test(parsed.address||''))return {ok:false,message:'Backup format not recognized.'};
 let k;
 try{k=decryptKey(parsed.enc,serverSecret());}
 catch{k=decryptKey(parsed.enc,password||'');}
 if(addressFromKey(k).toLowerCase()!==parsed.address.toLowerCase())
  return {ok:false,message:'Backup address does not match key.'};
 store.setWallet(userId,{name:parsed.name||'Restored',address:parsed.address,enc:encryptKey(k,serverSecret()),createdAt:new Date().toISOString()});
 return {ok:true,message:`Restored: \`${parsed.address}\``};
}
export async function handleWalletBatch(store,userId,{token,total,recipients,password},fetchFn=fetch){
 const parts=String(recipients||'').split(';').map(s=>s.trim()).filter(Boolean);
 if(!parts.length)return {ok:false,message:'Recipients: Name,0xAddress,percent; ...'};
 let sum=0;const rows=[];
 for(const part of parts){
  const [name,address,percent]=part.split(',').map(s=>s?.trim());
  if(!ADDRESS.test(address||'')||!(Number(percent)>0))
   return {ok:false,message:`Bad recipient: ${part}`};
  sum+=Number(percent);rows.push({name,address,percent:Number(percent)});
 }
 if(Math.abs(sum-100)>0.001)return {ok:false,message:'Percents must total 100.'};
 const lines=[];
 for(const row of rows){
  const amount=(Number(total)*row.percent/100).toFixed(6).replace(/0+$/,'').replace(/\.$/,'');
  const r=await handleWalletSend(store,userId,{token,to:row.address,amount,password},fetchFn);
  if(!r.ok)return {ok:false,message:`Stopped at ${row.name}: ${r.message}\nDone so far:\n${lines.join('\n')||'none'}`};
  lines.push(`${row.name}: ${amount} ${r.token||String(token).toUpperCase()} https://bscscan.com/tx/${r.hash}`);
 }
 return {ok:true,message:'Batch sent.\n'+lines.join('\n')};
}
const ROUTER='0x10ED43C718714eb63d5aA57B78B54704E256024E';
const WBNB='0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';
const padAddr=a=>a.slice(2).toLowerCase().padStart(64,'0');
const padNum=v=>v.toString(16).padStart(64,'0');
async function sendRaw(store,userId,fetchFn,k,from,{to,value=0n,data='0x'}){
 const tx={from,to,value:'0x'+value.toString(16),data};
 const [nonce,gasPrice,gas]=await Promise.all([
  rpc(fetchFn,'eth_getTransactionCount',[from,'pending']),
  rpc(fetchFn,'eth_gasPrice',[]),rpc(fetchFn,'eth_estimateGas',[tx])]);
 const raw=signLegacyTx(k,{nonce,gasPrice,gasLimit:gas,to,value,data});
 return rpc(fetchFn,'eth_sendRawTransaction',[raw]);
}
export async function handleWalletSwap(store,userId,{direction,amount,password},fetchFn=fetch){
 const w=store.getWallet(userId);
 if(!w)return {ok:false,message:'No wallet yet. Tap Generate or Import.'};
 const dir=String(direction||'').toUpperCase().replace(/\s/g,'');
 if(!['BNB>USDT','USDT>BNB'].includes(dir))
  return {ok:false,message:'Direction must be BNB>USDT or USDT>BNB.'};
 const value=parseUnits(amount),k=unlockWallet(store,userId,w,password);
 const [tokenIn,tokenOut]=dir==='BNB>USDT'?[WBNB,USDT]:[USDT,WBNB];
 const quoteData='0xd06ca61f'+padNum(value)+padNum(64n)+padNum(2n)+padAddr(tokenIn)+padAddr(tokenOut);
 const quote=await rpc(fetchFn,'eth_call',[{to:ROUTER,data:quoteData},'latest']);
 const out=BigInt('0x'+quote.slice(-64));
 const minOut=out*99n/100n,deadline=BigInt(Math.floor(Date.now()/1000)+600);
 const path=padNum(160n)+padNum(2n)+padAddr(tokenIn)+padAddr(tokenOut);
 let hash;
 if(dir==='BNB>USDT'){
  const data='0x7ff36ab5'+padNum(minOut)+path+padAddr(w.address)+padNum(deadline);
  hash=await sendRaw(store,userId,fetchFn,k,w.address,{to:ROUTER,value,data});
 }else{
  const approve='0x095ea7b3'+padAddr(ROUTER)+padNum(value);
  await sendRaw(store,userId,fetchFn,k,w.address,{to:USDT,data:approve});
  const data='0x18cbafe5'+padNum(value)+padNum(minOut)+path+padAddr(w.address)+padNum(deadline);
  hash=await sendRaw(store,userId,fetchFn,k,w.address,{to:ROUTER,data});
 }
 const outSymbol=dir==='BNB>USDT'?'USDT':'BNB';
 store.addHistory(userId,{type:'swap',token:outSymbol,amount:formatUnits(out),to:ROUTER,hash,at:new Date().toISOString()});
 return {ok:true,hash,message:`Swap sent: ${amount} ${dir.split('>')[0]} → ~${formatUnits(out)} ${outSymbol} (1% slippage guard).\nTx: https://bscscan.com/tx/${hash}`};
}
export async function handlePriceAlert(store,userId,{target},fetchFn=fetch){
 const price=await fetchFn('https://api.binance.com/api/v3/ticker/price?symbol=BNBUSDT')
  .then(r=>r.json()).then(j=>Number(j.price));
 if(target){
  const value=Number(target);
  if(!(value>0))return {ok:false,message:'Target must be a USD price, e.g. 900.'};
  store.setPriceAlert(userId,{target:value,above:value>=price});
  return {ok:true,message:`Alert set: BNB ${value>=price?'above':'below'} $${value}. Now $${price.toFixed(2)}. Tap Price to check.`};
 }
 const alert=store.getPriceAlert(userId);
 if(!alert)return {ok:true,message:`BNB now $${price.toFixed(2)}. Set a target to get an alert.`};
 const hit=alert.above?price>=alert.target:price<=alert.target;
 return {ok:true,message:`BNB now $${price.toFixed(2)}. Target $${alert.target}: ${hit?'🎯 HIT':'not yet'}.`};
}
export function handleScheduleAdd(store,userId,{token,to,amount,date}){
 if(!ADDRESS.test(to||''))return {ok:false,message:'Recipient must be a 0x address.'};
 parseUnits(amount);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return {ok:false,message:'Date must be YYYY-MM-DD.'};
 const tokenText=String(token||'USDT').trim();
 if(!presetToken(tokenText)&&!isCustomTokenInput(tokenText))
  return {ok:false,message:'Token must be BNB, USDT, USDC, WBNB, or a custom 0x contract address.'};
 const label=presetToken(tokenText)?.symbol||tokenText;
 store.addSchedule(userId,{token:label,to,amount:String(amount),date});
 return {ok:true,message:`Scheduled: ${amount} ${label} to \`${to}\` on ${date}.\nOn that day tap Schedule, then Execute (nothing sends alone).`};
}
export function handleScheduleList(store,userId){
 const list=store.listSchedules(userId);
 if(!list.length)return {ok:true,message:'No scheduled payments.'};
 const today=new Date().toISOString().slice(0,10);
 return {ok:true,message:list.map((s,i)=>`${i+1}. ${s.date}${s.date<=today?' ⏰ DUE':''} ${s.amount} ${s.token} → \`${s.to}\``).join('\n')};
}
export async function handleScheduleExecute(store,userId,{number,password},fetchFn=fetch){
 const index=parseInt(number,10)-1,s=store.listSchedules(userId)[index];
 if(!s)return {ok:false,message:'Schedule number not found.'};
 const r=await handleWalletSend(store,userId,{token:s.token,to:s.to,amount:s.amount,password},fetchFn);
 if(r.ok)store.deleteSchedule(userId,index);
 return r;
}
