export function validateBatch(recipients){
  const errors=[];
  if(!Array.isArray(recipients)||recipients.length===0)errors.push('At least one recipient');
  const seen=new Set();
  for(const r of recipients||[]){
    if(!r.name?.trim())errors.push('Recipient name required');
    if(!/^0x[0-9a-fA-F]{40}$/.test(r.address||''))errors.push(`Invalid address for ${r.name||'recipient'}`);
    if(!(Number(r.amount)>0))errors.push(`Amount must be positive for ${r.name||'recipient'}`);
    if(seen.has(r.address?.toLowerCase()))errors.push(`Duplicate address ${r.address}`);
    seen.add(r.address?.toLowerCase());
  }
  return errors;
}
export function batchTotal(recipients){return recipients.reduce((s,r)=>s+Number(r.amount||0),0);}
export function privacyReport(recipients){
  return {
    recipients:recipients.length,
    total:batchTotal(recipients),
    staysPrivate:['sender to recipient link','individual agent compensation','treasury structure','vendor relationships'],
    selectivelyDisclosable:['payment proof for auditor','total batch amount','recipient receipt'],
    publicOnChain:['deposit into privacy pool','private withdrawal scheduling']
  };
}
export function budgetGuard(recipients,cap){
  const total=batchTotal(recipients);
  return {total,cap,withinCap:total<=cap,headroom:cap-total};
}

export function applyPercentages(recipients,cap){
  const totalPct=recipients.reduce((s,r)=>s+Number(r.percent||0),0);
  return recipients.map(r=>({...r,
    amount:totalPct>0?Math.round((cap*Number(r.percent||0)/totalPct)*1e6)/1e6:0}));
}
export function equalSplit(recipients,cap){
  if(!recipients.length)return [];
  const pct=Math.round((100/recipients.length)*100)/100;
  return applyPercentages(recipients.map(r=>({...r,percent:pct})),cap);
}
export function percentageReport(recipients){
  const totalPct=recipients.reduce((s,r)=>s+Number(r.percent||0),0);
  return {totalPct,valid:Math.abs(totalPct-100)<0.01,
    message:Math.abs(totalPct-100)<0.01?'Percentages total 100%.':
      `Percentages total ${totalPct}%. Amounts auto-normalize to the budget cap.`};
}
