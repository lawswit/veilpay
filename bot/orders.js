// Order status for the Veilpay Discord bot.
// Honest boundary: Hinkal order status needs the operator's wallet
// session signature, which the bot never holds. So the bot tracks orders
// the operator registers, checks the deposit transaction on BNB Chain
// via public JSON-RPC, and points back to the app for Hinkal-side status.
export const BSC_RPC='https://bsc-dataseed.binance.org';

export function isOrderId(value){
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value||'');
}
export function isTxHash(value){
  return /^0x[0-9a-fA-F]{64}$/.test(value||'');
}

export async function txStatus(fetchFn,txHash,rpcUrl=BSC_RPC){
  const res=await fetchFn(rpcUrl,{
    method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_getTransactionReceipt',params:[txHash]})
  });
  if(!res.ok)throw new Error(`BNB Chain RPC HTTP ${res.status}`);
  const j=await res.json();
  if(j.error)throw new Error('BNB Chain RPC error: '+(j.error.message||'unknown'));
  if(!j.result)return {status:'pending',blockNumber:null};
  const ok=j.result.status==='0x1';
  return {
    status:ok?'completed':'failed',
    blockNumber:parseInt(j.result.blockNumber,16),
    gasUsed:parseInt(j.result.gasUsed,16)
  };
}

export function formatOrder(order){
  const lines=[
    `Order ${order.orderId}`,
    `Status: ${order.status}`,
    order.token?`Token: ${order.token}`:null,
    order.amount?`Amount: ${order.amount}`:null,
    order.txHash?`Deposit tx: [${order.txHash.slice(0,10)}…](https://bscscan.com/tx/${order.txHash})`:null,
    order.blockNumber?`Block: ${order.blockNumber}`:null,
    'Hinkal private withdrawal status is shown in the Veilpay app after wallet authorization.'
  ].filter(Boolean);
  return lines.join('\n');
}
