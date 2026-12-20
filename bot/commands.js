// Veilpay Discord slash commands and their handlers.
// Handlers are pure-ish (store + fetch injected) so they can be tested
// locally with mocks, without a Discord token. Replies are ephemeral in
// index.js so payroll details stay out of public channels.
import {validateBatch,batchTotal,privacyReport} from '../src/lib/payroll.js';
import {validateDiscordWebhook} from '../src/lib/features.js';
import {walletHelp,handleWalletGenerate,handleWalletImport,handleWalletBalance,handleWalletExport,handleWalletDelete,handleWalletSend,handleWalletList,handleWalletSwitch,handleWalletReceive,handleWalletHistory,handleGas,handleWalletSettings,handleWalletBackup,handleWalletRestore,handleWalletBatch,handleWalletSwap,handlePriceAlert,handleScheduleAdd,handleScheduleList,handleScheduleExecute,handleWalletAddToken} from './wallet.js';
import {presetToken,resolveToken,PRESET_SYMBOLS} from './tokens.js';
import {privateSendAuto} from './hinkal.js';
export {handleWalletGenerate,handleWalletImport,handleWalletBalance,handleWalletExport,handleWalletDelete,handleWalletSend,handleWalletList,handleWalletSwitch,handleWalletReceive,handleWalletHistory,handleGas,handleWalletSettings,handleWalletBackup,handleWalletRestore,handleWalletBatch,handleWalletSwap,handlePriceAlert,handleScheduleAdd,handleScheduleList,handleScheduleExecute,handleWalletAddToken};
import {parseTemplateRecipients,validateTemplate,templateToCsv,useTemplate,formatTemplate} from './templates.js';
import {isOrderId,isTxHash,txStatus,formatOrder} from './orders.js';
import {connectedMessage,orderAlertMessage,sendWebhook,maskWebhook,truncateAddress} from './alerts.js';

const APP_URL='https://lawswit.github.io/veilpay/';

export const commands=[
 {name:'veilpay',description:'Private agent payroll on BNB Chain',
  options:[
   {name:'menu',description:'Open the Veilpay button menu',type:1},
   {name:'help',description:'How to use the Veilpay bot',type:1},
   {name:'pay',description:'Send a private payment automatically from your bot wallet',type:1,options:[
    {name:'token',description:'Token to pay with',type:3,required:true,choices:[{name:'BNB',value:'BNB'},{name:'USDT',value:'USDT'},{name:'USDC',value:'USDC'},{name:'WBNB',value:'WBNB'},{name:'Custom contract',value:'CUSTOM'}]},
    {name:'recipient',description:'Recipient wallet address',type:3,required:true},
    {name:'amount',description:'Amount to pay',type:10,required:true},
    {name:'contract',description:'Custom BEP20 contract address (token=Custom)',type:3,required:false},
    {name:'agent',description:'Agent or contractor name',type:3,required:false}]},
   {name:'pay-history',description:'Your payment history with BscScan links',type:1},
   {name:'pay-tx',description:'Attach a tx hash to a prepared payment',type:1,options:[
    {name:'number',description:'Payment number from pay-history',type:4,required:true},
    {name:'tx',description:'Deposit tx hash',type:3,required:true}]},
   {name:'status',description:'Check a private send order or deposit tx',type:1,options:[
    {name:'order',description:'Order ID or deposit tx hash',type:3,required:true}]},
   {name:'track',description:'Track an order so status and alerts work',type:1,options:[
    {name:'order',description:'Order ID from Veilpay',type:3,required:true},
    {name:'tx',description:'Deposit tx hash',type:3,required:false},
    {name:'token',description:'Token symbol',type:3,required:false},
    {name:'amount',description:'Batch amount',type:10,required:false}]},
   {name:'template-save',description:'Save a batch template',type:1,options:[
    {name:'name',description:'Template name',type:3,required:true},
    {name:'recipients',description:'Name,0xAddress,percent; Name,0xAddress,percent',type:3,required:true}]},
   {name:'template-list',description:'List your batch templates',type:1},
   {name:'template-show',description:'Show one batch template',type:1,options:[
    {name:'name',description:'Template name',type:3,required:true}]},
   {name:'template-use',description:'Send a template batch privately at a budget cap',type:1,options:[
    {name:'name',description:'Template name',type:3,required:true},
    {name:'cap',description:'Budget cap',type:10,required:false},
    {name:'token',description:'Token symbol',type:3,required:false}]},
   {name:'template-delete',description:'Delete a batch template',type:1,options:[
    {name:'name',description:'Template name',type:3,required:true}]},
   {name:'alerts-set',description:'Save your Discord webhook for order alerts',type:1,options:[
    {name:'webhook',description:'Discord webhook URL (secret)',type:3,required:true},
    {name:'wallet',description:'Wallet address these alerts belong to',type:3,required:true}]},
   {name:'alerts-test',description:'Send a test alert to your webhook',type:1},
   {name:'alerts-status',description:'Show your alert configuration',type:1},
   {name:'alerts-off',description:'Remove your alert webhook',type:1},
   {name:'privacy',description:'Show what stays private',type:1},
   {name:'wallet',description:'Your bot wallet: buttons for everything',type:1},
   {name:'wallet-balance',description:'Show BNB, USDT, USDC, WBNB and custom balance',type:1},
   {name:'wallet-add-token',description:'Add custom BEP20 token by contract',type:1,options:[
    {name:'contract',description:'BEP20 contract address',type:3,required:true}]},
   {name:'wallet-list',description:'List your wallets',type:1},
   {name:'wallet-receive',description:'Receive address and QR',type:1},
   {name:'wallet-history',description:'Recent transactions',type:1},
   {name:'schedule-list',description:'List scheduled payments',type:1}
  ]}];

export function handlePay(store,userId,opt){
 // Back-compat: handlePay({recipient,...}) without store.
 if(opt===undefined){opt=store;store=null;userId=null;}
 const {recipient,amount,agent='Agent',token='USDT',tokenMeta=null}=opt||{};
 const symbol=String(tokenMeta?.symbol||token||'USDT').trim().toUpperCase();
 if(!tokenMeta&&!presetToken(symbol))
  return {ok:false,message:`Token must be ${PRESET_SYMBOLS.join(', ')}, or a custom 0x contract address.`};
 const batch=[{name:agent,address:recipient,amount}];
 const errors=validateBatch(batch);
 if(errors.length)return {ok:false,message:errors.join('\n')};
 const detected=tokenMeta?.custom?
  `Token detected: ${tokenMeta.symbol} (${tokenMeta.name}), decimals ${tokenMeta.decimals}`+
  (tokenMeta.balanceText?`, balance ${tokenMeta.balanceText}`:'')+'.\n':'';
 return {ok:true,batch,total:batchTotal(batch),token:symbol,
  message:detected+`Private payment validated for ${agent}. Total ${batchTotal(batch)} ${symbol}.`};
}

export function parsePayRecipients(opt){
 if(Array.isArray(opt?.recipients)&&opt.recipients.length)return opt.recipients;
 const text=String(opt?.recipientsText||opt?.recipient||'').trim();
 if(text.includes(',')){
  return text.split(/[;\n]+/).map(x=>x.trim()).filter(Boolean).map(part=>{
   const [name,address,amount]=part.split(',').map(x=>x?.trim());
   return {name:name||'Agent',address,amount};
  });
 }
 return [{name:opt?.agent||'Agent',address:text,amount:opt?.amount}];
}

// Discord payment: resolve token (custom fetched first), then send
// privately and automatically from the bot wallet via Hinkal.
// Deposit tx hash is recorded in History automatically.
export async function handlePayAsync(store,userId,opt,fetchFn=fetch,sendOpts){
 const input=String(opt?.contract||'').trim()||
  (String(opt?.token||'').trim().toUpperCase()==='CUSTOM'?'':opt?.token);
 if(!input)return {ok:false,message:'Custom token: paste the BEP20 contract address.'};
 const recipients=parsePayRecipients(opt);
 let meta;
 const owner=store?.getWallet?.(userId)?.address;
 if(!owner)return {ok:false,message:'No wallet yet. Tap Wallet → Generate or Import, fund it, then Pay. Payment sends automatically from that wallet.'};
 try{meta=await resolveToken(fetchFn,input,owner);}
 catch(e){return {ok:false,message:e.message};}
 if(meta.custom){
  if(store?.addCustomToken&&userId)store.addCustomToken(userId,
   {symbol:meta.symbol,name:meta.name,address:meta.address,decimals:meta.decimals});
  if(meta.balance!==undefined){
   const {formatUnits}=await import('./evm.js');
   meta={...meta,balanceText:`${formatUnits(meta.balance,meta.decimals)} ${meta.symbol}`};
  }
 }
 try{
  const sent=await privateSendAuto(store,userId,{meta,recipients},fetchFn,sendOpts);
  if(sent.ok&&meta.custom)
   sent.message=`Token detected: ${meta.symbol} (${meta.name}), decimals ${meta.decimals}, balance ${meta.balanceText}.\n`+sent.message;
  return sent;
 }catch(e){return {ok:false,message:'Private payment stopped, check balance/gas and try again: '+e.message};}
}

export async function handleTemplateUseAsync(store,userId,{name,cap=100,token='USDT',contract},fetchFn=fetch,sendOpts){
 const template=store.getTemplate(userId,name);
 if(!template)return {ok:false,message:`Template "${name}" not found.`};
 const {recipients,total,simulation}=useTemplate(template,{cap,token});
 if(!simulation.ok)return {ok:false,message:'Template not ready: '+simulation.warnings.join('; ')};
 return handlePayAsync(store,userId,{token,contract,recipients},fetchFn,sendOpts);
}

const bscLink=hash=>`[View on BscScan](https://bscscan.com/tx/${hash})`;
export function handlePayHistory(store,userId){
 const list=store.listPayments?store.listPayments(userId):[];
 if(!list.length)
  return {ok:true,message:'No payments yet. Tap Pay → New payment.'};
 return {ok:true,message:list.slice(0,10).map((p,i)=>
  `#${i+1} ${p.at?.slice(0,10)||''} ${p.amount} ${p.token} → ${p.agent||'Agent'} · ${p.status}`+
  (p.txHash?` · ${bscLink(p.txHash)}`:'')
 ).join('\n')};
}
export async function handlePayAttachTx(store,userId,{number,tx},fetchFn=fetch){
 const index=parseInt(number,10)-1;
 const list=store.listPayments?store.listPayments(userId):[];
 if(!list[index])return {ok:false,message:'Payment number not found. Check Pay → History.'};
 const hash=String(tx||'').trim();
 if(!isTxHash(hash))return {ok:false,message:'Tx must be a 0x transaction hash (66 characters).'};
 let status='submitted',blockNumber=null;
 try{const chain=await txStatus(fetchFn,hash);status=chain.status;blockNumber=chain.blockNumber;}
 catch{}
 const p=store.updatePayment(userId,index,{txHash:hash,status,blockNumber});
 return {ok:true,payment:p,
  message:`Payment #${index+1} updated: ${p.amount} ${p.token} → ${p.agent||'Agent'} · ${status}\nTx: ${bscLink(hash)}`};
}

export function handlePrivacy(){
 const p=privacyReport([]);
 return {ok:true,message:'Private: '+p.staysPrivate.join(', ')+
  '.\nSelective disclosure: '+p.selectivelyDisclosable.join(', ')+
  '.\nPublic on-chain: '+p.publicOnChain.join(', ')+'.'};
}

export function handleWallet(){return {ok:true,message:walletHelp()};}

export function handleTrack(store,userId,{order,tx='',token='',amount=null}){
 if(!isOrderId(order))return {ok:false,message:'Order ID must be the UUID shown in Veilpay.'};
 if(tx&&!isTxHash(tx))return {ok:false,message:'Tx must be a 0x transaction hash.'};
 const record={orderId:order,txHash:tx||null,token:token||null,amount,
  status:'submitted',notified:false,createdAt:new Date().toISOString()};
 store.saveOrder(userId,record);
 return {ok:true,order:record,message:'Tracking order.\n'+formatOrder(record)};
}

export async function handleStatus(store,userId,{order},fetchFn=fetch){
 const value=String(order||'').trim();
 let record=isOrderId(value)?store.getOrder(userId,value):null;
 const txHash=isTxHash(value)?value:record?.txHash;
 if(!record&&!txHash){
  return {ok:false,message:'Order not tracked yet. Run /veilpay track first, or pass the deposit tx hash.'};
 }
 if(txHash){
  const chain=await txStatus(fetchFn,txHash);
  if(record){
   record=store.updateOrder(userId,record.orderId,
    {status:chain.status,blockNumber:chain.blockNumber});
   await maybeAlert(store,userId,record,fetchFn);
  }else{
   record={orderId:'(deposit tx)',txHash,status:chain.status,blockNumber:chain.blockNumber};
  }
 }
 return {ok:true,order:record,message:formatOrder(record)};
}

async function maybeAlert(store,userId,order,fetchFn){
 if(!['completed','failed'].includes(order.status)||order.notified)return false;
 const alerts=store.getAlerts(userId);
 if(!alerts?.webhook)return false;
 await sendWebhook(fetchFn,alerts.webhook,orderAlertMessage(order));
 store.updateOrder(userId,order.orderId,{notified:true});
 return true;
}

export function handleTemplateSave(store,userId,{name,recipients}){
 let parsed;
 try{parsed=parseTemplateRecipients(recipients);}
 catch(e){return {ok:false,message:e.message};}
 const errors=validateTemplate(parsed);
 if(errors.length)return {ok:false,message:errors.join('\n')};
 const template={recipients:parsed,savedAt:new Date().toISOString()};
 store.saveTemplate(userId,name,template);
 return {ok:true,template,message:'Saved.\n'+formatTemplate(name,template)};
}

export function handleTemplateList(store,userId){
 const names=store.listTemplates(userId);
 return {ok:true,message:names.length?
  'Your templates:\n'+names.map(n=>`- ${n}`).join('\n'):
  'No templates yet. Save one with /veilpay template-save.'};
}

export function handleTemplateShow(store,userId,{name}){
 const template=store.getTemplate(userId,name);
 if(!template)return {ok:false,message:`Template "${name}" not found.`};
 return {ok:true,template,message:formatTemplate(name,template)+
  '\nCSV:\n```csv\n'+templateToCsv(template.recipients)+'\n```'};
}

export function handleTemplateUse(store,userId,{name,cap=100,token='USDT'}){
 const template=store.getTemplate(userId,name);
 if(!template)return {ok:false,message:`Template "${name}" not found.`};
 const {recipients,total,simulation}=useTemplate(template,{cap,token});
 const lines=recipients.map(r=>`- ${r.name}: ${r.amount} ${token}`);
 const warnings=simulation.warnings.length?
  '\nWarnings: '+simulation.warnings.join('; '):'';
 return {ok:simulation.ok,recipients,total,
  message:`Template "${name}" at cap ${cap} ${token}, total ${total} ${token}:\n`+
   lines.join('\n')+warnings+
   `\nTap Use template / run template-use to send it privately and automatically from your bot wallet.`};
}

export function handleTemplateDelete(store,userId,{name}){
 const existed=store.deleteTemplate(userId,name);
 return {ok:existed,message:existed?`Deleted template "${name}".`:
  `Template "${name}" not found.`};
}

export async function handleAlertsSet(store,userId,{webhook,wallet},fetchFn=fetch){
 if(!validateDiscordWebhook(webhook))
  return {ok:false,message:'Not a Discord webhook URL. Create one in channel settings, integrations, webhooks.'};
 if(!truncateAddress(wallet))
  return {ok:false,message:'Wallet must be a 0x address. Alerts are bound to that wallet.'};
 store.setAlerts(userId,{webhook,wallet:wallet.toLowerCase()});
 await sendWebhook(fetchFn,webhook,connectedMessage(wallet));
 return {ok:true,message:`Alerts saved for ${truncateAddress(wallet)} and a test message was sent. Webhook: ${maskWebhook(webhook)}`};
}

export async function handleAlertsTest(store,userId,fetchFn=fetch){
 const alerts=store.getAlerts(userId);
 if(!alerts?.webhook)return {ok:false,message:'No alerts saved. Run /veilpay alerts-set first.'};
 await sendWebhook(fetchFn,alerts.webhook,connectedMessage(alerts.wallet));
 return {ok:true,message:'Test alert sent.'};
}

export function handleAlertsStatus(store,userId){
 const alerts=store.getAlerts(userId);
 if(!alerts?.webhook)return {ok:true,message:'No alerts saved for you.'};
 return {ok:true,message:`Alerts on for ${truncateAddress(alerts.wallet)}. Webhook: ${maskWebhook(alerts.webhook)}`};
}

export function handleAlertsOff(store,userId){
 store.clearAlerts(userId);
 return {ok:true,message:'Alerts removed. Your webhook was deleted from the bot store.'};
}
