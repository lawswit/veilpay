// Batch templates for the Veilpay Discord bot.
// Format, one recipient per semicolon:
//   Research Agent,0x1111...1111,40; Security Agent,0x2222...2222,60
// The third field is a percentage of the budget cap when the template is
// used, matching the web app's percentage allocation.
import {validateBatch,applyPercentages,batchTotal} from '../src/lib/payroll.js';
import {simulateBatch} from '../src/lib/features.js';

export function parseTemplateRecipients(text){
  const rows=String(text||'').split(';').map(s=>s.trim()).filter(Boolean);
  if(!rows.length)throw new Error('Add at least one recipient: Name,0xAddress,percent');
  return rows.map(row=>{
    const parts=row.split(',').map(s=>s.trim());
    if(parts.length!==3)throw new Error(`Bad recipient "${row}". Use Name,0xAddress,percent`);
    const [name,address,percentText]=parts;
    const percent=Number(percentText);
    if(!(percent>0))throw new Error(`Percent must be positive for ${name||'recipient'}`);
    return {name,address,percent};
  });
}

export function validateTemplate(recipients){
  const errors=[];
  const totalPct=recipients.reduce((s,r)=>s+Number(r.percent||0),0);
  if(Math.abs(totalPct-100)>0.01)errors.push(`Percentages total ${totalPct}%, must total 100%`);
  // Reuse batch validation with percent standing in for amount.
  errors.push(...validateBatch(recipients.map(r=>({...r,amount:r.percent}))));
  return errors;
}

export function templateToCsv(recipients){
  return ['name,address,percent',
    ...recipients.map(r=>`${r.name},${r.address},${r.percent}`)].join('\n');
}

export function useTemplate(template,{cap=100,token='USDT'}={}){
  const recipients=applyPercentages(template.recipients,cap);
  const sim=simulateBatch(recipients,{cap,token});
  return {recipients,total:batchTotal(recipients),simulation:sim};
}

export function formatTemplate(name,template){
  const lines=template.recipients.map(r=>`- ${r.name}: ${r.percent}% (${r.address.slice(0,5)}...${r.address.slice(-4)})`);
  return [`Template "${name}" (${template.recipients.length} recipients):`,...lines].join('\n');
}
