import test from 'node:test';import assert from 'node:assert';
import {validateBatch,batchTotal,privacyReport,budgetGuard} from '../src/lib/payroll.js';
import {buildPrivateSendBody,BNB_CHAIN_ID} from '../src/lib/hinkal.js';
const A='0x1111111111111111111111111111111111111111';
const B='0x2222222222222222222222222222222222222222';
test('valid batch passes',()=>assert.deepEqual(validateBatch([{name:'Agent A',address:A,amount:10},{name:'Agent B',address:B,amount:5}]),[]));
test('duplicate and invalid rejected',()=>assert.ok(validateBatch([{name:'A',address:A,amount:1},{name:'B',address:A,amount:-1}]).length>=2));
test('total and budget guard',()=>{assert.equal(batchTotal([{amount:10},{amount:2.5}]),12.5);assert.equal(budgetGuard([{amount:10}],20).withinCap,true);});
test('privacy report separates private and public',()=>{const r=privacyReport([{name:'A',address:A,amount:1}]);assert.ok(r.staysPrivate.length>=3);assert.ok(r.publicOnChain.length>=1);});
test('private send body targets BNB mainnet',()=>{const b=buildPrivateSendBody({sessionId:'s',nonce:'n',tokenAddress:A,recipients:[{address:B,amount:3}]});assert.equal(b.chainId,56);assert.equal(BNB_CHAIN_ID,56);});
import {handlePay,handlePrivacy,commands} from '../bot/commands.js';
test('discord pay command validates and prepares',()=>{
 const r=handlePay({recipient:A,amount:0.01,agent:'Research Agent'});
 assert.equal(r.ok,true);assert.equal(r.total,0.01);
 assert.equal(handlePay({recipient:'bad',amount:1}).ok,false);
});
test('discord privacy command and registration shape',()=>{
 assert.ok(handlePrivacy().message.includes('Private:'));
 assert.equal(commands[0].name,'veilpay');
});
import {applyPercentages,equalSplit,percentageReport} from '../src/lib/payroll.js';
test('percentages auto-adjust to budget cap',()=>{
 const r=applyPercentages([{name:'A',percent:40},{name:'B',percent:60}],1000);
 assert.equal(r[0].amount,400);assert.equal(r[1].amount,600);
 const n=applyPercentages([{name:'A',percent:1},{name:'B',percent:3}],100);
 assert.equal(n[0].amount,25);assert.equal(n[1].amount,75);
});
test('equal split and percentage report',()=>{
 const r=equalSplit([{name:'A'},{name:'B'},{name:'C'},{name:'D'}],200);
 assert.equal(r[0].amount,50);assert.equal(percentageReport(r).valid,true);
});
import {handleWallet} from '../bot/commands.js';
import {validateLinkedWallet,linkChallenge} from '../bot/wallet.js';
test('discord wallet simple buttons, hot wallet warning',()=>{
 const m=handleWallet().message;
 assert.ok(m.includes('Generate = new wallet'));
 assert.ok(m.includes('Hot wallet: keep small funds here'));
 assert.ok(linkChallenge('123','n').includes('123'));
 assert.equal(validateLinkedWallet({address:A,signature:'0x'+'a'.repeat(130)}),true);
 assert.equal(validateLinkedWallet({address:A,signature:'bad'}),false);
});
import {normalizePrivateKey,exportEncryptedKey,importEncryptedKey,maskKey} from '../src/lib/keystore.js';
test('private key import normalize and mask',()=>{
 assert.equal(normalizePrivateKey('A'.repeat(64)),'0x'+'a'.repeat(64));
 assert.throws(()=>normalizePrivateKey('xyz'));
 assert.ok(maskKey('b'.repeat(64)).includes('…'));
});
test('encrypted export and import roundtrip',async()=>{
 const key='0x'+'c'.repeat(64);
 const json=await exportEncryptedKey(key,'correct horse battery');
 assert.ok(!json.includes('c'.repeat(64)));
 assert.equal(await importEncryptedKey(json,'correct horse battery'),key);
 await assert.rejects(()=>importEncryptedKey(json,'wrong passphrase'));
});
import {simulateBatch,privateReceipts,quorumStatus,nextSchedule,scheduleDue,filterHistory,historyStats,merchantCheckoutLink,parseMerchantParams,taxProof,validateDiscordWebhook,encryptBatch,decryptBatch} from '../src/lib/features.js';
test('simulation ok and warnings',()=>{const s=simulateBatch([{name:'A',address:A,amount:40},{name:'B',address:B,amount:60}],{cap:100});assert.equal(s.ok,true);assert.equal(s.total,100);assert.equal(s.allowanceNeeded,100);assert.equal(s.perRecipient[0].share,40);});
test('private receipts are per recipient only',()=>{const r=privateReceipts([{name:'A',address:A,amount:40},{name:'B',address:B,amount:60}]);assert.equal(r.length,2);assert.ok(!JSON.stringify(r[0]).includes(B));assert.ok(r[0].receiptId.startsWith('vp-'));});
test('quorum needs unique approvers',()=>{assert.equal(quorumStatus([{address:A},{address:A}],2).met,false);assert.equal(quorumStatus([{address:A},{address:B}],2).met,true);});
test('schedule weekly monthly due',()=>{assert.equal(nextSchedule('2026-12-21T00:00:00Z','weekly'),'2026-12-28T00:00:00.000Z');assert.equal(scheduleDue({nextRun:'2026-12-20T00:00:00Z'},new Date('2026-12-21')),true);assert.equal(nextSchedule('2026-12-21','once'),null);});
test('history filter and stats by token',()=>{const o=[{token:'USDT',total:10},{token:'BNB',total:1},{token:'USDT',total:5}];assert.equal(filterHistory(o,'USDT').length,2);assert.equal(historyStats(o).byToken.USDT.total,15);});
test('merchant link roundtrip',()=>{const l=merchantCheckoutLink('https://x.io','/veilpay/',{amount:25,token:'USDT',merchant:'Shop'});const p=parseMerchantParams(new URL(l).search);assert.deepEqual(p,{amount:25,token:'USDT',merchant:'Shop'});});
test('tax proof withholds addresses',()=>{const t=taxProof([{name:'A',address:A,amount:40}]);assert.equal(t.total,40);assert.ok(!JSON.stringify(t).includes(A));});
test('discord webhook validation',()=>{assert.equal(validateDiscordWebhook('https://discord.com/api/webhooks/1/abc'),true);assert.equal(validateDiscordWebhook('https://evil.example/api/webhooks/1/abc'),false);});
test('encrypted batch password roundtrip',async()=>{const data=[{name:'A',address:A,amount:1}];const enc=await encryptBatch(data,'correct horse');assert.ok(!enc.includes(A));assert.deepEqual(await decryptBatch(enc,'correct horse'),data);await assert.rejects(()=>decryptBatch(enc,'wrong password'));});
import {parseTokenAmount,formatTokenAmount,decodeDepositAmount} from '../src/lib/hinkal.js';
test('BSC 18-decimal amount conversion exact',()=>{
 assert.equal(parseTokenAmount(0.01),10000000000000000n);
 assert.equal(parseTokenAmount('0.004'),4000000000000000n);
 assert.equal(parseTokenAmount(100),100n*10n**18n);
 assert.equal(formatTokenAmount(30847658678992422n),'0.030847658678992422');
 assert.throws(()=>parseTokenAmount('1e-2'));
});
test('private send body amounts are raw 18-decimal units',()=>{
 const b=buildPrivateSendBody({sessionId:'s',nonce:'n',tokenAddress:A,
  recipients:[{address:B,amount:0.01}]});
 assert.equal(b.recipients[0].amount,'10000000000000000');
});
test('small cap percentages keep sub-cent amounts',()=>{
 const r=applyPercentages([{name:'A',percent:40},{name:'B',percent:60}],0.01);
 assert.equal(r[0].amount,0.004);assert.equal(r[1].amount,0.006);
});
test('deposit amount decoded from prooflessDeposit calldata incl fee',()=>{
 const word=v=>BigInt(v).toString(16).padStart(64,'0');
 // head: tokens offset 0x40, amounts offset 0x80; tokens[1], amounts[1]=30847658678992422
 const data='0x12345678'+word(0x40)+word(0x80)+word(1)
  +'55d398326f99059ff775485246999027b3197955'.padStart(64,'0')
  +word(1)+word(30847658678992422n);
 assert.equal(decodeDepositAmount(data),30847658678992422n);
 assert.ok(decodeDepositAmount(data)>parseTokenAmount(0.01));
 assert.equal(decodeDepositAmount('0x1234'),null);
 assert.equal(decodeDepositAmount(null),null);
});
import {webhookStorageKey,loadWalletWebhook,saveWalletWebhook} from '../src/lib/features.js';
test('discord webhook is per wallet, isolated and locked without wallet',()=>{
 const store={m:new Map(),getItem(k){return this.m.get(k)||null;},
  setItem(k,v){this.m.set(k,v);},removeItem(k){this.m.delete(k);}};
 const hook='https://discord.com/api/webhooks/1/secret-a';
 assert.equal(webhookStorageKey(A.toUpperCase().replace('0X','0x')),'veilpayWebhook:'+A);
 saveWalletWebhook(store,A,hook);
 assert.equal(loadWalletWebhook(store,A),hook);
 assert.equal(loadWalletWebhook(store,B),''); // other wallet sees nothing
 assert.equal(loadWalletWebhook(store,null),'');
 assert.throws(()=>saveWalletWebhook(store,null,hook),/Connect the wallet/);
 assert.throws(()=>saveWalletWebhook(store,B,'https://evil.example/x'),/Not a Discord/);
 saveWalletWebhook(store,B,'https://discord.com/api/webhooks/2/secret-b');
 assert.equal(loadWalletWebhook(store,A),hook); // A unchanged by B
 saveWalletWebhook(store,A,''); // clear only A
 assert.equal(loadWalletWebhook(store,A),'');
 assert.equal(loadWalletWebhook(store,B),'https://discord.com/api/webhooks/2/secret-b');
});
import {readFileSync} from 'node:fs';
test('connect handler survives init: account declared before webhook load (TDZ regression)',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const decl=html.indexOf('let account=null');
 const load=html.indexOf('\nloadWalletWebhook();');
 const handler=html.indexOf("$('connect').onclick");
 assert.ok(decl>-1&&load>-1&&handler>-1);
 assert.ok(decl<load,'account must be declared before loadWalletWebhook() runs');
 assert.equal(html.split('let account=null').length-1,1);
 assert.ok(html.includes("method:'eth_requestAccounts'"));
 assert.ok(html.includes('loadWalletConnect'));
});
test('webhook success message names truncated active wallet',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.ok(html.includes("'Veilpay webhook connected. on '+account.slice(0,5)+'...'+account.slice(-4)+' wallet Order alerts will appear here.'"));
 const acct='0x38a5B85cBB547F6a757377fcDcB6Ca1d5504975d';
 assert.equal('Veilpay webhook connected. on '+acct.slice(0,5)+'...'+acct.slice(-4)+' wallet Order alerts will appear here.',
  'Veilpay webhook connected. on 0x38a...975d wallet Order alerts will appear here.');
});
