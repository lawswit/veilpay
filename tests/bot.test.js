// Local mock tests for the Veilpay Discord bot. No Discord token, no
// network: store is in-memory and fetch is a recording mock.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../bot/store.js';
import {
  commands,handlePay,handlePayHistory,handlePayAttachTx,handleTrack,handleStatus,handleTemplateSave,
  handleTemplateList,handleTemplateShow,handleTemplateUse,
  handleTemplateDelete,handleAlertsSet,handleAlertsTest,
  handleAlertsStatus,handleAlertsOff
} from '../bot/commands.js';
import {connectedMessage,maskWebhook} from '../bot/alerts.js';

const A='0x1111111111111111111111111111111111111111';
const B='0x2222222222222222222222222222222222222222';
const WALLET='0x38a5B85cBB547F6a757377fcDcB6Ca1d5504975d';
const ORDER='7692f00c-74f6-4592-b149-bd72399c6e15';
const TX='0x'+'ab'.repeat(32);
const HOOK='https://discord.com/api/webhooks/123456789012345678/mock-token-value';

function mockFetch(receiptStatus='0x1'){
  const calls=[];
  const fn=async(url,opts={})=>{
    calls.push({url,body:opts.body?JSON.parse(opts.body):null});
    if(String(url).includes('bsc-dataseed')){
      return {ok:true,json:async()=>({result:receiptStatus===null?null:
        {status:receiptStatus,blockNumber:'0x2a',gasUsed:'0x5208'}})};
    }
    return {ok:true,status:204,json:async()=>({})};
  };
  fn.calls=calls;
  return fn;
}

test('command tree has status, template, and alerts subcommands',()=>{
  const subs=commands[0].options.map(o=>o.name);
  for(const s of ['pay','status','track','template-save','template-list',
    'template-show','template-use','template-delete','alerts-set',
    'alerts-test','alerts-status','alerts-off','privacy','wallet'])
    assert.ok(subs.includes(s),s);
  for(const s of ['wallet-balance','wallet-add-token','wallet-list','wallet-receive','wallet-history']) assert.ok(subs.includes(s),s);
});

test('pay validates batch + legacy history tx attach',async()=>{
  const r=handlePay({recipient:A,amount:10,agent:'Research Agent',token:'BNB'});
  assert.equal(r.ok,true);assert.equal(r.total,10);assert.equal(r.token,'BNB');
  assert.match(r.message,/10 BNB/);
  assert.equal(handlePay({recipient:A,amount:10,token:'usdt'}).token,'USDT');
  assert.equal(handlePay({recipient:A,amount:10,token:'BTC'}).ok,false);
  assert.equal(handlePay({recipient:'nope',amount:10}).ok,false);
  // History: prepared -> attach tx -> completed with clickable BscScan.
  const store=createStore(null);
  const prep=handlePay(store,'u-pay',{recipient:A,amount:5,agent:'Research Agent',token:'USDT'});
  assert.equal(prep.ok,true);assert.doesNotMatch(prep.message,/prepared|sign the deposit/);
  store.addPayment('u-pay',{token:'USDT',amount:'5',agent:'Research Agent',status:'prepared',txHash:null,at:new Date().toISOString()});
  assert.match(handlePayHistory(store,'u-pay').message,/#1 .*5 USDT.*prepared/);
  const hash='0x'+'ab'.repeat(32);
  const fetchFn=async()=>({ok:true,json:async()=>({result:{status:'0x1',blockNumber:'0x10',gasUsed:'0x5208'}})});
  const done=await handlePayAttachTx(store,'u-pay',{number:'1',tx:hash},fetchFn);
  assert.equal(done.ok,true);assert.match(done.message,/completed/);
  assert.match(done.message,new RegExp('\\[View on BscScan\\]\\(https://bscscan\\.com/tx/'+hash+'\\)'));
  assert.match(handlePayHistory(store,'u-pay').message,/completed.*View on BscScan/);
  assert.equal((await handlePayAttachTx(store,'u-pay',{number:'9',tx:hash},fetchFn)).ok,false);
  assert.equal((await handlePayAttachTx(store,'u-pay',{number:'1',tx:'bad'},fetchFn)).ok,false);
  assert.deepEqual(labelsOf(sectionMenu('pay')),
    ['New payment','History','⬅ Back to menu']);
  assert.ok(!JSON.stringify(sectionMenu('pay')).includes('Add tx hash'));
});

test('template save/list/show/use/delete, isolated per user',()=>{
  const store=createStore(null);
  const save=handleTemplateSave(store,'user1',{name:'core',
    recipients:`Research Agent,${A},40; Security Agent,${B},60`});
  assert.equal(save.ok,true);
  assert.match(handleTemplateList(store,'user1').message,/core/);
  assert.match(handleTemplateList(store,'user2').message,/No templates/);
  assert.match(handleTemplateShow(store,'user1',{name:'core'}).message,/name,address,percent/);
  const use=handleTemplateUse(store,'user1',{name:'core',cap:100,token:'USDT'});
  assert.equal(use.total,100);
  assert.deepEqual(use.recipients.map(r=>r.amount),[40,60]);
  assert.equal(handleTemplateDelete(store,'user1',{name:'core'}).ok,true);
  assert.equal(handleTemplateShow(store,'user1',{name:'core'}).ok,false);
});

test('template rejects bad percentages and duplicate addresses',()=>{
  const store=createStore(null);
  assert.equal(handleTemplateSave(store,'u',{name:'x',
    recipients:`A,${A},30; B,${B},30`}).ok,false);
  assert.equal(handleTemplateSave(store,'u',{name:'x',
    recipients:`A,${A},50; B,${A},50`}).ok,false);
});

test('alerts set sends connected message, masks webhook, per-user isolation',async()=>{
  const store=createStore(null);
  const fetchFn=mockFetch();
  const r=await handleAlertsSet(store,'user1',{webhook:HOOK,wallet:WALLET},fetchFn);
  assert.equal(r.ok,true);
  assert.equal(fetchFn.calls[0].url,HOOK);
  assert.equal(fetchFn.calls[0].body.content,
    'Veilpay webhook connected. on 0x38a...975d wallet Order alerts will appear here.');
  assert.ok(!r.message.includes('mock-token-value'),'webhook secret never echoed');
  assert.match(handleAlertsStatus(store,'user1').message,/Alerts on for 0x38a\.\.\.975d/);
  assert.match(handleAlertsStatus(store,'user2').message,/No alerts/);
  const t=await handleAlertsTest(store,'user1',fetchFn);
  assert.equal(t.ok,true);
  assert.equal(handleAlertsOff(store,'user1').ok,true);
  assert.match(handleAlertsStatus(store,'user1').message,/No alerts/);
  assert.equal((await handleAlertsSet(store,'u',{webhook:'https://evil.example/x',wallet:WALLET},fetchFn)).ok,false);
  assert.equal(maskWebhook(HOOK),'https://discord.com/api/webhooks/1234.../••••');
  assert.equal(connectedMessage(WALLET),
    'Veilpay webhook connected. on 0x38a...975d wallet Order alerts will appear here.');
});

test('order track + status via mock RPC, alert fired once on completion',async()=>{
  const store=createStore(null);
  const fetchFn=mockFetch('0x1');
  await handleAlertsSet(store,'user1',{webhook:HOOK,wallet:WALLET},fetchFn);
  const track=handleTrack(store,'user1',{order:ORDER,tx:TX,token:'USDT',amount:0.01});
  assert.equal(track.ok,true);
  const status=await handleStatus(store,'user1',{order:ORDER},fetchFn);
  assert.equal(status.order.status,'completed');
  assert.equal(status.order.blockNumber,42);
  const alerts=fetchFn.calls.filter(c=>String(c.url).includes('discord.com'));
  assert.equal(alerts.length,2,'connected + one order alert');
  assert.match(alerts[1].body.content,/Veilpay order completed/);
  await handleStatus(store,'user1',{order:ORDER},fetchFn);
  assert.equal(fetchFn.calls.filter(c=>String(c.url).includes('discord.com')).length,2,
    'no duplicate alert');
});

test('status by tx hash alone, pending, and unknown order guidance',async()=>{
  const store=createStore(null);
  const pending=await handleStatus(store,'u',{order:TX},mockFetch(null));
  assert.equal(pending.order.status,'pending');
  const unknown=await handleStatus(store,'u',{order:ORDER},mockFetch());
  assert.equal(unknown.ok,false);
  assert.match(unknown.message,/track first/);
  assert.equal(handleTrack(store,'u',{order:'not-a-uuid'}).ok,false);
});

import {mainMenu,sectionMenu,resultScreen,MODALS,routeButton,routeModal} from '../bot/menu.js';

const buttonsOf=screen=>screen.components.flatMap(r=>r.components);
const labelsOf=screen=>buttonsOf(screen).map(b=>b.label);

test('main menu embed has Telegram-style navigation buttons',()=>{
  const menu=mainMenu();
  assert.match(menu.embeds[0].title,/Veilpay/);
  assert.match(menu.embeds[0].description,/Pay agents\. Reveal nothing/);
  for(const label of ['Wallet','Pay','Status','Help'])
    assert.ok(labelsOf(menu).includes(label),label);
  const link=buttonsOf(menu).find(b=>b.style===5);
  assert.equal(link.url,'https://lawswit.github.io/veilpay/');
  assert.ok(buttonsOf(menu).every(b=>b.type===2));
  assert.ok(menu.components.every(r=>r.components.length<=5));
});

test('every section has actions plus a back button to main menu',()=>{
  for(const section of ['pay','status','templates','alerts','help']){
    const screen=sectionMenu(section);
    const back=buttonsOf(screen).find(b=>/Back to menu/.test(b.label));
    assert.ok(back,section);
    assert.equal(back.custom_id,'veilpay:menu');
    assert.deepEqual(routeButton(back.custom_id),{action:'show',section:'menu'});
  }
  assert.deepEqual(routeButton('veilpay:templates'),{action:'show',section:'templates'});
  assert.deepEqual(routeButton('veilpay:privacy'),{action:'run',command:'privacy'});
  assert.deepEqual(routeButton('veilpay:run:alerts-test'),{action:'run',command:'alerts-test'});
  assert.deepEqual(routeButton('veilpay:unknown-old-button'),{action:'show',section:'menu'});
});

test('input buttons open modals with the right fields',()=>{
  assert.deepEqual(routeButton('veilpay:modal:pay'),{action:'modal',modal:'pay'});
  const pay=MODALS.pay();
  assert.equal(pay.custom_id,'veilpay:modal:pay');
  assert.deepEqual(pay.components.map(r=>r.components[0].custom_id),
    ['token','recipient','amount','agent']);
  assert.equal(routeModal(pay.custom_id),'pay');
  assert.equal(routeModal('veilpay:modal:nope'),null);
  const alerts=MODALS['alerts-set']();
  assert.deepEqual(alerts.components.map(r=>r.components[0].custom_id),
    ['webhook','wallet']);
  for(const name of Object.keys(MODALS)){
    const m=MODALS[name]();
    assert.ok(m.title.length<=45,name);
    assert.ok(m.components.length>=1&&m.components.length<=5,name);
    assert.ok(m.components.every(r=>r.components[0].type===4),name);
  }
});

test('result screen returns to its section and main menu',()=>{
  const screen=resultScreen('Done','ok','templates');
  assert.deepEqual(buttonsOf(screen).map(b=>b.custom_id),
    ['veilpay:templates','veilpay:menu']);
});

test('command tree exposes menu and help entry points',()=>{
  const subs=commands[0].options.map(o=>o.name);
  assert.equal(subs[0],'menu');
  assert.ok(subs.includes('help'));
});

import {keccak256,addressFromKey,parseUnits,formatUnits} from '../bot/evm.js';
import {handleWalletGenerate,handleWalletImport,handleWalletBalance,handleWalletExport,handleWalletSend,handleWalletDelete} from '../bot/wallet.js';
import {handleInteraction} from '../bot/interactions.js';

function rpcMock({bnb='0x0',usdt='0x0'}={}){
  const calls=[];
  const fn=async(url,opts={})=>{
    const body=JSON.parse(opts.body);calls.push(body);
    const result={
      eth_getBalance:bnb,
      eth_call:usdt,
      eth_getTransactionCount:'0x0',
      eth_gasPrice:'0x3b9aca00',
      eth_estimateGas:'0x5208',
      eth_sendRawTransaction:'0x'+'cd'.repeat(32)
    }[body.method];
    return {ok:true,json:async()=>({result})};
  };
  fn.calls=calls;return fn;
}
const KEY1='0x'+'0'.repeat(63)+'1';

test('evm vectors: keccak empty, key 1 address, units',()=>{
  assert.equal(keccak256(Buffer.alloc(0)).toString('hex'),
    'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
  assert.equal(addressFromKey(1n),'0x7e5f4552091a69125d5dfcb7b8c2659029395bdf');
  assert.equal(formatUnits(parseUnits('0.01')),'0.01');
});

test('wallet generate: no password, encrypted store, fund-first, export confirm',async()=>{
  const store=createStore(null);
  const r=await handleWalletGenerate(store,'u1',{},rpcMock());
  assert.equal(r.ok,true);
  assert.match(r.message,/New wallet, balance 0\. Fund it first/);
  const saved=store.getWallet('u1');
  assert.ok(saved.enc.data);
  assert.equal(handleWalletExport(store,'u1',{confirm:'nope'}).ok,false);
  const exp=handleWalletExport(store,'u1',{confirm:'EXPORT'});
  assert.match(exp.message,/0x[0-9a-f]{64}/);
  assert.equal((await handleWalletGenerate(store,'u1',{},rpcMock())).ok,true,'multi-wallet allowed');
});

test('wallet import detects balance, send USDT signs and broadcasts mock',async()=>{
  const store=createStore(null);
  const fetchFn=rpcMock({bnb:'0x'+(10n**16n).toString(16),usdt:'0x'+(5n*10n**18n).toString(16)});
  const imp=await handleWalletImport(store,'u2',{key:KEY1},fetchFn);
  assert.equal(imp.address,'0x7e5f4552091a69125d5dfcb7b8c2659029395bdf');
  assert.match(imp.message,/🟡 BNB: 0\.01/);assert.match(imp.message,/💵 USDT: 5/);
  const bal=await handleWalletBalance(store,'u2',fetchFn);
  assert.match(bal.message,/💵 USDT: 5/);
  const sent=await handleWalletSend(store,'u2',
    {token:'USDT',to:B,amount:'1.5'},fetchFn);
  assert.equal(sent.ok,true);
  assert.match(sent.message,/Sent 1\.5 USDT/);
  const raw=fetchFn.calls.find(c=>c.method==='eth_sendRawTransaction');
  assert.match(raw.params[0],/^0x[0-9a-f]+$/);
  const poor=await handleWalletSend(store,'u2',
    {token:'USDT',to:B,amount:'99'},fetchFn);
  assert.equal(poor.ok,false);assert.match(poor.message,/Not enough USDT/);
  assert.equal(handleWalletDelete(store,'u2',{confirm:'DELETE'}).ok,true);
  assert.equal(store.getWallet('u2'),null);
});

test('wallet menu buttons and modals route',async()=>{
  // No wallet: only Generate/Import/Help/Menu.
  assert.deepEqual(labelsOf(sectionMenu('wallet')),
    ['Generate','Import','Help','⬅ Menu']);
  const screen=sectionMenu('wallet',{hasWallet:true,address:A});
  assert.deepEqual(labelsOf(screen),
    ['Balance','Receive','Send','Add token','Export','Delete','⬅ Menu']);
  assert.deepEqual(routeButton('veilpay:wallet'),{action:'show',section:'wallet'});
  assert.deepEqual(routeButton('veilpay:run:wallet-balance'),{action:'run',command:'wallet-balance'});
  assert.deepEqual(MODALS['wallet-send']().components.map(r=>r.components[0].custom_id),
    ['token','to','amount']);
  for(const m of Object.values(MODALS))
    assert.ok(!m().components.some(r=>r.components[0].custom_id==='password'),'no password column');
  assert.deepEqual(MODALS['wallet-import']().components.map(r=>r.components[0].custom_id),
    ['name','key']);
  assert.deepEqual(MODALS.pay().components.map(r=>r.components[0].custom_id),
    ['token','recipient','amount','agent']);
  const store=createStore(null);
  const res=await handleInteraction(store,{type:2,user:{id:'u3'},
    data:{options:[{name:'wallet-generate'}]}});
  assert.equal(res.type,9);
});

import {handleWalletList,handleWalletSwitch,handleWalletReceive,handleWalletHistory,handleGas,handleWalletSettings,handleWalletBackup,handleWalletRestore,handleWalletBatch,handleWalletSwap,handlePriceAlert,handleScheduleAdd,handleScheduleList,handleScheduleExecute} from '../bot/wallet.js';

function fullMock(){
  const calls=[];
  const fn=async(url,opts={})=>{
    if(String(url).includes('binance.com'))
      return {ok:true,json:async()=>({price:'900.00'})};
    const body=JSON.parse(opts.body);calls.push(body);
    let result={
      eth_getBalance:'0x'+(10n**18n).toString(16),
      eth_getTransactionCount:'0x0',eth_gasPrice:'0x3b9aca00',
      eth_estimateGas:'0x30d40',
      eth_sendRawTransaction:'0x'+'ef'.repeat(32)
    }[body.method];
    if(body.method==='eth_call'){
      result=body.params[0].data.startsWith('0xd06ca61f')
        ?'0x'+'0'.repeat(64)+(900n*10n**18n).toString(16).padStart(64,'0')
        :'0x'+(100n*10n**18n).toString(16).padStart(64,'0');
    }
    return {ok:true,json:async()=>({result})};
  };
  fn.calls=calls;return fn;
}

test('multi-wallet, QR receive, backup/restore, settings guard',async()=>{
  const store=createStore(null),fetchFn=fullMock();
  await handleWalletImport(store,'u',{key:KEY1,name:'Main'},fetchFn);
  await handleWalletGenerate(store,'u',{name:'Second'},fetchFn);
  assert.match(handleWalletList(store,'u').message,/Second/);
  assert.equal(handleWalletSwitch(store,'u',{number:'1'}).ok,true);
  const qr=handleWalletReceive(store,'u');
  assert.match(qr.image,/qrserver/);assert.match(qr.message,/0x7e5f/);
  const backup=handleWalletBackup(store,'u',{confirm:'BACKUP'});
  const json=backup.message.match(/\{.*\}/s)[0];
  const store2=createStore(null);
  assert.equal(handleWalletRestore(store2,'u',{backup:json}).ok,true);
  assert.equal(handleWalletSettings(store,'u',{whitelist:B,dailyLimit:'10'}).ok,true);
  const blocked=await handleWalletSend(store,'u',{token:'USDT',to:A,amount:'1'},fetchFn);
  assert.match(blocked.message,/whitelist/);
  const over=await handleWalletSend(store,'u',{token:'USDT',to:B,amount:'11'},fetchFn);
  assert.match(over.message,/Daily limit/);
});

test('batch pay, history, gas, price alert, schedule execute',async()=>{
  const store=createStore(null),fetchFn=fullMock();
  await handleWalletImport(store,'u',{key:KEY1},fetchFn);
  const batch=await handleWalletBatch(store,'u',{token:'USDT',total:'10',
    recipients:`Agent One,${A},40; Agent Two,${B},60`},fetchFn);
  assert.equal(batch.ok,true);assert.match(batch.message,/Agent One: 4 USDT/);
  assert.match(handleWalletHistory(store,'u').message,/send 6 USDT/);
  assert.match((await handleGas(fetchFn)).message,/Gas: 1\.00 gwei/);
  assert.match((await handlePriceAlert(store,'u',{target:'900'},fetchFn)).message,/Alert set/);
  assert.match((await handlePriceAlert(store,'u',{},fetchFn)).message,/HIT/);
  assert.equal(handleScheduleAdd(store,'u',{token:'USDT',to:B,amount:'1',date:'2020-01-01'}).ok,true);
  assert.match(handleScheduleList(store,'u').message,/DUE/);
  assert.equal((await handleScheduleExecute(store,'u',{number:'1'},fetchFn)).ok,true);
  assert.match(handleScheduleList(store,'u').message,/No scheduled/);
});

test('swap BNB to USDT quotes and broadcasts mock',async()=>{
  const store=createStore(null),fetchFn=fullMock();
  await handleWalletImport(store,'u',{key:KEY1},fetchFn);
  const r=await handleWalletSwap(store,'u',{direction:'BNB>USDT',amount:'1'},fetchFn);
  assert.equal(r.ok,true);assert.match(r.message,/→ ~900 USDT/);
  const bad=await handleWalletSwap(store,'u',{direction:'BTC>USDT',amount:'1'},fetchFn);
  assert.equal(bad.ok,false);
});

test('wallet menu simple state-aware, advanced tools slash-only',()=>{
  for(const ctx of [{},{hasWallet:true,address:A}]){
    const screen=sectionMenu('wallet',ctx);
    assert.ok(screen.components.length<=3);
    assert.ok(buttonsOf(screen).length<=7);
    for(const label of ['Batch pay','Swap','History','Wallets','Switch','Settings','Gas','Backup','Restore','Price alert','Schedule','Schedules','Execute'])
      assert.ok(!labelsOf(screen).includes(label),label);
  }
  const subs=commands[0].options.map(o=>o.name);
  assert.ok(subs.length<=25,'Discord subcommand limit');
});


test('slow button defers instantly then edits original (no 3s timeout)',async()=>{
  const store=createStore(null);
  const calls=[];
  const fetchFn=async(url,opts)=>{calls.push({url,opts});return {ok:true,status:200};};
  const res=await handleInteraction(store,{type:3,user:{id:'slow1'},
    application_id:'app1',token:'tok1',
    data:{custom_id:'veilpay:run:wallet-balance'}},fetchFn);
  assert.equal(res.type,6,'deferred update ack');
  await new Promise(r=>setTimeout(r,30));
  assert.equal(calls.length,1);
  assert.match(calls[0].url,/webhooks\/app1\/tok1\/messages\/@original/);
  assert.equal(calls[0].opts.method,'PATCH');
  assert.match(calls[0].opts.body,/No wallet yet/);
  // State-aware via interaction: no wallet -> Generate only.
  const w=await handleInteraction(store,{type:3,user:{id:'slow1'},
    data:{custom_id:'veilpay:wallet'}});
  assert.deepEqual(labelsOf(w.data),['Generate','Import','Help','⬅ Menu']);
});

import {handlePayAsync} from '../bot/commands.js';
import {handleWalletAddToken} from '../bot/wallet.js';
import {fetchTokenMeta,PRESET_TOKENS} from '../bot/tokens.js';

const CUSTOM='0x3333333333333333333333333333333333333333';
const abiStr=t=>{const b=Buffer.from(t);return '0x'+(32).toString(16).padStart(64,'0')
 +b.length.toString(16).padStart(64,'0')+b.toString('hex').padEnd(64,'0');};
function tokenMock(){
 const calls=[];
 const fn=async(url,opts={})=>{
  if(String(url).includes('binance.com'))
   return {ok:true,json:async()=>({price:'900.00'})};
  if(String(url).includes('api.hinkal.io/create-session'))
   return {ok:true,json:async()=>({ok:true})};
  if(String(url).includes('api.hinkal.io/private-send/'))
   return {ok:true,json:async()=>({status:'completed'})};
  if(String(url).includes('api.hinkal.io/private-send')){
   calls.push({hinkal:JSON.parse(opts.body),sig:opts.headers['x-hinkal-request-signature']});
   const totalIn=JSON.parse(opts.body).recipients.reduce((a,r)=>a+BigInt(r.amount),0n);
   const amt=(totalIn+totalIn/10n).toString(16).padStart(64,'0');
   const data='0x12345678'+(0).toString(16).padStart(64,'0')
    +(64).toString(16).padStart(64,'0')+(1).toString(16).padStart(64,'0')+amt;
   return {ok:true,json:async()=>({orderId:ORDER,fee:'0.1',amountIn:String(totalIn+totalIn/10n),
    txData:{to:'0x4444444444444444444444444444444444444444',data,value:'0'}})};
  }
  const body=JSON.parse(opts.body);calls.push(body);
  const {method,params}=body;let result='0x0';
  if(method==='eth_getBalance')result='0x'+(10n**18n).toString(16);
  else if(method==='eth_getCode')result=params[0]===CUSTOM?'0x6000':'0x';
  else if(method==='eth_getTransactionCount')result='0x0';
  else if(method==='eth_gasPrice')result='0x3b9aca00';
  else if(method==='eth_estimateGas')result='0x30d40';
  else if(method==='eth_sendRawTransaction')result='0x'+'ef'.repeat(32);
  else if(method==='eth_getTransactionReceipt')result={status:'0x1',blockNumber:'0x10'};
  else if(method==='eth_call'){
   const {to,data}=params[0];
   if(to===CUSTOM&&data.startsWith('0x06fdde03'))result=abiStr('My Token');
   else if(to===CUSTOM&&data.startsWith('0x95d89b41'))result=abiStr('MYT');
   else if(to===CUSTOM&&data.startsWith('0x313ce567'))result='0x'+(6).toString(16).padStart(64,'0');
   else if(to===CUSTOM)result='0x'+(12500000n).toString(16).padStart(64,'0');
   else result='0x'+(7n*10n**18n).toString(16).padStart(64,'0');
  }
  return {ok:true,json:async()=>({result})};
 };
 fn.calls=calls;return fn;
}

test('preset tokens USDC WBNB BNB USDT in pay choices and balance',async()=>{
 assert.deepEqual(PRESET_TOKENS.map(t=>t.symbol),['BNB','USDT','USDC','WBNB']);
 const pay=commands[0].options.find(o=>o.name==='pay');
 assert.deepEqual(pay.options[0].choices.map(c=>c.value),
  ['BNB','USDT','USDC','WBNB','CUSTOM']);
 const store=createStore(null),fetchFn=tokenMock();
 await handleWalletImport(store,'u',{key:KEY1},fetchFn);
 const bal=await handleWalletBalance(store,'u',fetchFn);
 assert.match(bal.message,/🟡 BNB: 1/);assert.match(bal.message,/💵 USDT: 7/);
 assert.match(bal.message,/🔵 USDC: 7/);assert.match(bal.message,/🟠 WBNB: 7/);
 const sent=await handleWalletSend(store,'u',{token:'USDC',to:B,amount:'2'},fetchFn);
 assert.equal(sent.ok,true);assert.match(sent.message,/Sent 2 USDC/);
 const prep=await handlePayAsync(store,'u',{token:'WBNB',recipient:A,amount:1},fetchFn);
 assert.equal(prep.ok,true);assert.equal(prep.token,'WBNB');
 assert.match(prep.message,/sent automatically/);
 assert.match(prep.message,/View on BscScan/);
 assert.equal(prep.status,'completed');
 assert.match(handlePayHistory(store,'u').message,/completed.*View on BscScan/);
});

test('custom contract fetched first: name symbol decimals balance, send + pay',async()=>{
 const store=createStore(null),fetchFn=tokenMock();
 await handleWalletImport(store,'u',{key:KEY1},fetchFn);
 const meta=await fetchTokenMeta(fetchFn,CUSTOM,store.getWallet('u').address);
 assert.equal(meta.name,'My Token');assert.equal(meta.symbol,'MYT');
 assert.equal(meta.decimals,6);assert.equal(meta.balance,12500000n);
 await assert.rejects(()=>fetchTokenMeta(fetchFn,A),/No contract/);
 const added=await handleWalletAddToken(store,'u',{contract:CUSTOM},fetchFn);
 assert.equal(added.ok,true);
 assert.match(added.message,/MYT \(My Token\)/);
 assert.match(added.message,/Decimals: 6/);
 assert.match(added.message,/Balance: 12\.5 MYT/);
 const bal=await handleWalletBalance(store,'u',fetchFn);
 assert.match(bal.message,/🪙 MYT: 12\.5 \(My Token\)/);
 const sent=await handleWalletSend(store,'u',{token:CUSTOM,to:B,amount:'2.5'},fetchFn);
 assert.equal(sent.ok,true);
 assert.match(sent.message,/Detected MYT \(My Token\), decimals 6, balance 12\.5/);
 assert.match(sent.message,/Sent 2\.5 MYT/);
 assert.match(handleWalletHistory(store,'u').message,/send 2\.5 MYT/);
 const prep=await handlePayAsync(store,'u',
  {token:'CUSTOM',contract:CUSTOM,recipient:A,amount:3,agent:'Agent'},fetchFn);
 assert.equal(prep.ok,true);assert.equal(prep.token,'MYT');
 assert.match(prep.message,/Token detected: MYT \(My Token\), decimals 6, balance 12\.5 MYT/);
 assert.match(handlePayHistory(store,'u').message,/3 MYT.*completed.*View on BscScan/);
 assert.equal(store.listCustomTokens('u').length,1,'saved once, deduped');
 const bad=await handleWalletSend(store,'u',{token:'DOGE',to:B,amount:'1'},fetchFn);
 assert.equal(bad.ok,false);assert.match(bad.message,/custom 0x contract/);
});

import {handleTemplateUseAsync} from '../bot/commands.js';
test('private pay auto-sends multi-recipient + template, txhash in history',async()=>{
 const store=createStore(null),fetchFn=tokenMock();
 await handleWalletImport(store,'u',{key:KEY1},fetchFn);
 const multi=await handlePayAsync(store,'u',
  {token:'USDT',recipient:`Research,${A},2; Security,${B},3`},fetchFn);
 assert.equal(multi.ok,true,multi.message);
 assert.equal(multi.total,'5');assert.equal(multi.recipients.length,2);
 assert.match(multi.message,/sent automatically/);
 assert.match(multi.message,/Research: 2 USDT/);
 assert.match(multi.message,/Security: 3 USDT/);
 assert.match(multi.message,/Deposit tx: \[View on BscScan\]/);
 const hinkal=fetchFn.calls.find(c=>c.hinkal);
 assert.equal(hinkal.hinkal.recipients.length,2);
 assert.equal(hinkal.hinkal.tokenAddress,'0x55d398326f99059fF775485246999027B3197955');
 assert.ok(hinkal.sig&&hinkal.sig.length===128,'request signed');
 assert.match(handlePayHistory(store,'u').message,/#1 .*5 USDT.*completed.*View on BscScan/);
 handleTemplateSave(store,'u',{name:'core',recipients:`Research,${A},40; Security,${B},60`});
 const tpl=await handleTemplateUseAsync(store,'u',{name:'core',cap:5,token:'USDT'},fetchFn);
 assert.equal(tpl.ok,true,tpl.message);assert.equal(tpl.total,'5');
 assert.equal(tpl.recipients.length,2);
 const noWallet=await handlePayAsync(store,'nobody',{token:'USDT',recipient:A,amount:1},fetchFn);
 assert.equal(noWallet.ok,false);assert.match(noWallet.message,/No wallet yet/);
});

import {_resetInteractionGuards} from '../bot/interactions.js';
test('modal pay submit acks type5 deferred, dedupe + double-click lock',async()=>{
 _resetInteractionGuards();
 const store=createStore(null);const calls=[];
 const fetchFn=async(url,opts)=>{calls.push({url,opts});return {ok:true,status:200};};
 const modal={type:5,id:'int-1',user:{id:'m1'},application_id:'app1',token:'tok1',
  message:{id:'src1'},data:{custom_id:'veilpay:modal:pay',components:[
   {components:[{custom_id:'token',value:'USDT'}]},
   {components:[{custom_id:'recipient',value:A}]},
   {components:[{custom_id:'amount',value:'1'}]}]}};
 const res=await handleInteraction(store,modal,fetchFn);
 assert.equal(res.type,5,'modal slow ack must be type5, not type6');
 assert.equal(res.data.flags,64,'ephemeral');
 // Same interaction redelivered: acked, not executed again.
 const dup=await handleInteraction(store,modal,fetchFn);
 assert.equal(dup.type,5);
 // Double-click: new interaction, same user+command while in flight.
 const again=await handleInteraction(store,{...modal,id:'int-2'},fetchFn);
 assert.equal(again.type,4);
 assert.match(JSON.stringify(again.data),/Still processing/);
 await new Promise(r=>setTimeout(r,50));
 assert.equal(calls.length,1,'exactly one followup edit, one execution');
 assert.match(calls[0].opts.body,/No wallet yet/);
 // Lock released after completion: next tap runs again.
 const after=await handleInteraction(store,{...modal,id:'int-3'},fetchFn);
 assert.equal(after.type,5);
 await new Promise(r=>setTimeout(r,50));
 assert.equal(calls.length,2);
 _resetInteractionGuards();
});
