// Hinkal Private Send from the bot wallet, fully automatic in Discord.
// Same flow as the web app, but the bot wallet signs locally:
// session signature -> prepare order -> approve exact amount (batch +
// Hinkal fee, decoded from deposit calldata) -> wait receipt ->
// simulate deposit -> broadcast deposit -> poll order briefly.
// No "prepared, sign in the app" step. Keys never leave memory.
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {formatUnits,parseUnits,publicKeyCompressed,signDigest,signLegacyTx,signMessage} from './evm.js';
import {BSC_RPC} from './orders.js';
import {balances,unlockWallet} from './wallet.js';

export const HINKAL_API='https://api.hinkal.io';
const ADDRESS=/^0x[0-9a-fA-F]{40}$/;
const padAddr=a=>a.slice(2).toLowerCase().padStart(64,'0');
const padNum=v=>v.toString(16).padStart(64,'0');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

// prooflessDeposit pulls sum(amounts) = batch + fee via transferFrom.
export function decodeDepositAmount(data){
 try{
  if(!data||!data.startsWith('0x')||data.length<2+8+128)return null;
  const hex=data.slice(10);
  const word=i=>BigInt('0x'+hex.slice(i*64,(i+1)*64));
  const off=Number(word(1));
  if(!Number.isSafeInteger(off)||off%32)return null;
  const start=off/32,len=Number(word(start));
  if(!Number.isSafeInteger(len)||len<1||len>64)return null;
  let sum=0n;for(let i=0;i<len;i++)sum+=word(start+1+i);
  return sum>0n?sum:null;
 }catch{return null;}
}

async function rpc(fetchFn,method,params){
 const res=await fetchFn(BSC_RPC,{method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
 if(!res.ok)throw new Error(`BNB Chain RPC HTTP ${res.status}`);
 const j=await res.json();
 if(j.error)throw new Error(j.error.message||'BNB Chain RPC error');
 return j.result;
}
async function sendRaw(fetchFn,k,from,{to,value=0n,data='0x',gasLimit}){
 const tx={from,to,value:'0x'+value.toString(16),data};
 const [nonce,gasPrice,gas]=await Promise.all([
  rpc(fetchFn,'eth_getTransactionCount',[from,'pending']),
  rpc(fetchFn,'eth_gasPrice',[]),
  gasLimit?Promise.resolve(gasLimit):rpc(fetchFn,'eth_estimateGas',[tx])]);
 const raw=signLegacyTx(k,{nonce,gasPrice,gasLimit:gas,to,value,data});
 return rpc(fetchFn,'eth_sendRawTransaction',[raw]);
}
async function waitReceipt(fetchFn,hash,tries=45,delayMs=2000){
 for(let i=0;i<tries;i++){
  const r=await rpc(fetchFn,'eth_getTransactionReceipt',[hash]);
  if(r)return r;
  if(delayMs)await sleep(delayMs);
 }
 return null;
}

// Ephemeral Hinkal session keypair (request signing), wallet signs the
// session authorization exactly like the web app.
function hinkalSign(sessionKey,binding,payload){
 const hash=createHash('sha256').update(binding+'\n'+payload).digest();
 const {r,s}=signDigest(sessionKey,hash);
 return r.toString(16).padStart(64,'0')+s.toString(16).padStart(64,'0');
}
async function createSession(fetchFn,walletKey,address){
 let sessionKey;
 do{sessionKey=BigInt('0x'+randomBytes(32).toString('hex'));}
 while(sessionKey===0n||sessionKey>=0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n);
 const clientPublicKey=publicKeyCompressed(sessionKey);
 const sessionId=randomUUID();
 const message='Authorize Hinkal session\nSession ID: '+sessionId+
  '\nPublic Key: '+clientPublicKey+
  '\nThis signature can also be used to submit transactions.';
 const signature=signMessage(walletKey,message);
 const body={signature,address,sessionId,clientPublicKey,nonce:randomUUID(),useEIP712:false};
 const payload=JSON.stringify(body);
 const hash=createHash('sha256').update(payload).digest();
 const {r,s}=signDigest(sessionKey,hash);
 const requestSignature=r.toString(16).padStart(64,'0')+s.toString(16).padStart(64,'0');
 const res=await fetchFn(HINKAL_API+'/create-session',{method:'POST',
  headers:{'content-type':'application/json','x-hinkal-request-signature':requestSignature},
  body:payload});
 if(!res.ok)throw new Error('Hinkal session HTTP '+res.status+' '+
  (await res.text().catch(()=>'')).slice(0,160));
 return {sessionId,sessionKey};
}

// recipients: [{name,address,amount}] amount decimal string/number.
// meta: resolved token {symbol,address|null,native,decimals,custom?}
export async function privateSendAuto(store,userId,{meta,recipients},fetchFn=fetch,opts={}){
 const w=store.getWallet(userId);
 if(!w)return {ok:false,message:'No wallet yet. Tap Wallet → Generate or Import, fund it, then Pay again. Payment sends automatically from that wallet.'};
 if(!recipients?.length)return {ok:false,message:'At least one recipient.'};
 for(const r of recipients)
  if(!ADDRESS.test(r.address||''))return {ok:false,message:`Invalid address for ${r.name||'recipient'}.`};
 const seen=new Set();
 for(const r of recipients){
  const a=r.address.toLowerCase();
  if(seen.has(a))return {ok:false,message:`Duplicate address ${r.address}.`};
  seen.add(a);
 }
 let rows,totalRaw=0n;
 try{
  rows=recipients.map(r=>{const raw=parseUnits(String(r.amount),meta.decimals);
   totalRaw+=raw;return {...r,raw};});
 }catch(e){return {ok:false,message:e.message};}
 const k=unlockWallet(store,userId,w);
 const b=await balances(fetchFn,w.address);
 const have=meta.native?b.bnb:(meta.balance!==undefined?meta.balance:b[meta.symbol.toLowerCase()]||0n);
 if(have<totalRaw)return {ok:false,message:
  `Not enough ${meta.symbol}: need ${formatUnits(totalRaw,meta.decimals)} + Hinkal fee, you have ${formatUnits(have,meta.decimals)}. Fund the bot wallet first.`};
 if(b.bnb===0n)return {ok:false,message:'No BNB for gas. Fund a little BNB first.'};

 const session=await createSession(fetchFn,k,w.address);
 const body={sessionId:session.sessionId,nonce:randomUUID(),chainId:56,
  tokenAddress:meta.native?'native':meta.address,
  recipients:rows.map(r=>({address:r.address,amount:String(r.raw)})),
  timestamp:Date.now()};
 const payload=JSON.stringify(body);
 const res=await fetchFn(HINKAL_API+'/private-send',{method:'POST',
  headers:{'content-type':'application/json',
   'x-hinkal-request-signature':hinkalSign(session.sessionKey,'POST /private-send',payload)},
  body:payload});
 if(!res.ok)throw new Error('Hinkal private-send HTTP '+res.status+' '+
  (await res.text().catch(()=>'')).slice(0,160));
 const order=await res.json();
 const tx=order.txData||{};
 if(!tx.to||!tx.data)throw new Error('Hinkal order did not include deposit transaction data.');
 const depositValue=tx.value?BigInt(tx.value):0n;

 let approveHash=null;
 if(!meta.native){
  const spender=order.approvalAddress||order.spender||order.allowanceSpender||tx.to;
  const depositWei=decodeDepositAmount(tx.data)
   ||(order.amountIn&&/^\d+$/.test(String(order.amountIn))?BigInt(order.amountIn):null)
   ||totalRaw;
  const amountWei=depositWei>totalRaw?depositWei:totalRaw;
  if(have<amountWei)return {ok:false,message:
   `Not enough ${meta.symbol}: deposit pulls ${formatUnits(amountWei,meta.decimals)} (batch ${formatUnits(totalRaw,meta.decimals)} + Hinkal fee), you have ${formatUnits(have,meta.decimals)}. Nothing sent.`};
  const allowanceData='0xdd62ed3e'+padAddr(w.address)+padAddr(spender);
  const allowance=BigInt(await rpc(fetchFn,'eth_call',
   [{to:meta.address,data:allowanceData},'latest'])||'0x0');
  if(allowance<amountWei){
   approveHash=await sendRaw(fetchFn,k,w.address,{to:meta.address,
    data:'0x095ea7b3'+padAddr(spender)+padNum(amountWei)});
   const receipt=await waitReceipt(fetchFn,approveHash,opts.receiptTries??45,opts.delayMs??2000);
   if(!receipt)throw new Error('Approval not confirmed yet. Approve tx '+approveHash+' — no deposit sent, try Pay again.');
   if(receipt.status!=='0x1')throw new Error('Approval reverted. No deposit sent.');
  }
 }
 // Simulate exact deposit first: revert costs nothing.
 await rpc(fetchFn,'eth_call',[{from:w.address,to:tx.to,data:tx.data,
  value:'0x'+depositValue.toString(16)},'latest']);
 const hash=await sendRaw(fetchFn,k,w.address,{to:tx.to,value:depositValue,
  data:tx.data,gasLimit:tx.gasLimit?BigInt(tx.gasLimit):undefined});

 const total=formatUnits(totalRaw,meta.decimals);
 const record={token:meta.symbol,tokenAddress:meta.address||null,
  tokenName:meta.name||null,decimals:meta.decimals,amount:total,
  to:rows.length===1?rows[0].address:null,
  agent:rows.length===1?(rows[0].name||'Agent'):rows.length+' recipients',
  recipients:rows.map(r=>({name:r.name||'Agent',address:r.address,
   amount:formatUnits(r.raw,meta.decimals)})),
  orderId:order.orderId||null,status:'submitted',txHash:hash,
  approveHash,at:new Date().toISOString()};
 store.addPayment(userId,record);
 if(order.orderId&&store.saveOrder)store.saveOrder(userId,
  {orderId:order.orderId,txHash:hash,token:meta.symbol,amount:Number(total),
   status:'submitted',notified:false,createdAt:record.at});
 store.addHistory(userId,{type:'private-pay',token:meta.symbol,
  tokenAddress:meta.address||null,amount:total,
  to:record.to||rows[0].address,hash,at:record.at});

 // Poll briefly; deposit is already sent either way.
 let status='submitted';
 const pollMs=opts.pollMs??90000,intervalMs=opts.intervalMs??5000;
 if(order.orderId&&pollMs>0){
  const start=Date.now();
  while(Date.now()-start<pollMs){
   try{
    const q='sessionId='+session.sessionId+'&nonce='+randomUUID();
    const r=await fetchFn(HINKAL_API+'/private-send/'+order.orderId+'?'+q,
     {headers:{'x-hinkal-request-signature':
       hinkalSign(session.sessionKey,'GET /private-send/:orderId',q)}});
    if(r.ok){const j=await r.json();
     if(j.status==='completed'||j.status==='failed'){status=j.status;break;}
     if(j.status)status=j.status;}
   }catch{break;}
   if(intervalMs===0||Date.now()-start>=pollMs)break;
   await sleep(intervalMs);
  }
  if(status!=='submitted'){
   store.updatePayment(userId,0,{status});
   if(store.updateOrder)store.updateOrder(userId,order.orderId,{status});
  }
 }
 const lines=rows.map(r=>`- ${r.name||'Agent'}: ${formatUnits(r.raw,meta.decimals)} ${meta.symbol}`);
 return {ok:true,hash,approveHash,orderId:order.orderId||null,status,
  token:meta.symbol,total,recipients:record.recipients,
  message:`✅ Private payment sent automatically from your bot wallet.\n`+
   lines.join('\n')+`\nTotal: ${total} ${meta.symbol}`+
   (order.orderId?`\nOrder: \`${order.orderId}\` · ${status}`:'')+
   (approveHash?`\nApprove tx: [View on BscScan](https://bscscan.com/tx/${approveHash})`:'')+
   `\nDeposit tx: [View on BscScan](https://bscscan.com/tx/${hash})`+
   (status==='submitted'?'\nHinkal is routing the private withdrawals. Check Status with the order ID.':'')};
}
