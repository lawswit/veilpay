// Hinkal Private Send integration for BNB Chain mainnet (chain 56).
// Flow: session signature, prepare order, approve if required, sign and
// broadcast deposit, poll private withdrawals. No keys are stored here;
// the connected wallet signs every step.
export const HINKAL_API='https://api.hinkal.io';
export const BNB_CHAIN_ID=56;
// BSC USDT/USDC/WBNB all use 18 decimals (unlike Ethereum USDT's 6).
export const TOKEN_DECIMALS=18;
// Exact decimal -> raw integer conversion. Never use floats for money:
// 0.01 USDT on BSC is 10000000000000000 raw units.
export function parseTokenAmount(value,decimals=TOKEN_DECIMALS){
  const s=String(value).trim();
  if(!/^\d+(\.\d+)?$/.test(s))throw new Error('Invalid token amount: '+value);
  const [whole,frac='']=s.split('.');
  if(frac.length>decimals)throw new Error('Too many decimal places: '+value);
  return BigInt(whole)*10n**BigInt(decimals)+BigInt(frac.padEnd(decimals,'0')||'0');
}
export function formatTokenAmount(raw,decimals=TOKEN_DECIMALS){
  const v=BigInt(raw),base=10n**BigInt(decimals);
  const whole=v/base,frac=(v%base).toString().padStart(decimals,'0').replace(/0+$/,'');
  return frac?whole+'.'+frac:String(whole);
}
// prooflessDeposit(address[] tokens,uint256[] amounts,...) pulls
// sum(amounts) via transferFrom, and that sum is batch total + Hinkal fee,
// which is MORE than the batch total. Approving only the batch total
// reverts with "BEP20: transfer amount exceeds allowance", so the approve
// amount must be decoded from the deposit calldata itself.
export function decodeDepositAmount(data){
  try{
    if(!data||!data.startsWith('0x')||data.length<2+8+128)return null;
    const hex=data.slice(10); // strip 0x + 4-byte selector
    const word=i=>BigInt('0x'+hex.slice(i*64,(i+1)*64));
    const amountsOffset=Number(word(1)); // second head word: uint256[] offset
    if(!Number.isSafeInteger(amountsOffset)||amountsOffset%32)return null;
    const start=amountsOffset/32;
    const len=Number(word(start));
    if(!Number.isSafeInteger(len)||len<1||len>64)return null;
    let sum=0n;
    for(let i=0;i<len;i++)sum+=word(start+1+i);
    return sum>0n?sum:null;
  }catch{return null;}
}
export function buildPrivateSendBody({sessionId,nonce,tokenAddress,recipients}){
  return {sessionId,nonce,chainId:BNB_CHAIN_ID,tokenAddress,
    recipients:recipients.map(r=>({address:r.address,
      amount:String(parseTokenAmount(r.amount))}))};
}
export async function createSession(fetchFn,walletAddress,signMessage){
  const nonce=crypto.randomUUID();
  const signature=await signMessage(`Authorize Hinkal session\nSession ID: ${nonce}`);
  const res=await fetchFn(`${HINKAL_API}/create-session`,{method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({address:walletAddress,nonce,signature})});
  if(!res.ok)throw new Error(`Hinkal session HTTP ${res.status}`);
  return res.json();
}
export async function preparePrivateSend(fetchFn,body,requestSignature){
  const res=await fetchFn(`${HINKAL_API}/private-send`,{method:'POST',
    headers:{'content-type':'application/json','x-hinkal-request-signature':requestSignature},
    body:JSON.stringify(body)});
  if(!res.ok)throw new Error(`Hinkal private-send HTTP ${res.status}`);
  return res.json();
}
export async function pollOrder(fetchFn,orderId,sessionId,requestSignature,{intervalMs=3000,timeoutMs=180000}={}){
  const start=Date.now();
  while(Date.now()-start<timeoutMs){
    const q=new URLSearchParams({sessionId,nonce:crypto.randomUUID()});
    const res=await fetchFn(`${HINKAL_API}/private-send/${orderId}?${q}`,
      {headers:{'x-hinkal-request-signature':requestSignature}});
    if(res.ok){const j=await res.json();if(j.status==='completed'||j.status==='failed')return j;}
    await new Promise(r=>setTimeout(r,intervalMs));
  }
  throw new Error('Hinkal order polling timed out');
}
