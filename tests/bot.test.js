// Local mock tests for the Veilpay Discord bot. No Discord token, no
// network: store is in-memory and fetch is a recording mock.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../bot/store.js';
import {
  commands,handlePay,handleTrack,handleStatus,handleTemplateSave,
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
  assert.ok(!subs.includes('import-key'),'bot never handles private keys');
});

test('pay prepares a validated batch',()=>{
  const r=handlePay({recipient:A,amount:10,agent:'Research Agent'});
  assert.equal(r.ok,true);assert.equal(r.total,10);
  assert.equal(handlePay({recipient:'nope',amount:10}).ok,false);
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
  for(const label of ['Pay','Status','Templates','Alerts','Privacy','Wallet','Help'])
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
    ['recipient','amount','agent']);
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
