// Hinkal Private Send integration for BNB Chain mainnet (chain 56).
// Flow: session signature, prepare order, approve if required, sign and
// broadcast deposit, poll private withdrawals. No keys are stored here;
// the connected wallet signs every step.
export const HINKAL_API='https://api.hinkal.io';
export const BNB_CHAIN_ID=56;
export function buildPrivateSendBody({sessionId,nonce,tokenAddress,recipients}){
  return {sessionId,nonce,chainId:BNB_CHAIN_ID,tokenAddress,
    recipients:recipients.map(r=>({address:r.address,amount:String(r.amount)}))};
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
