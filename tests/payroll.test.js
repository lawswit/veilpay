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
test('discord wallet never asks private key',()=>{
 const m=handleWallet().message;
 assert.ok(m.includes('Link existing wallet'));
 assert.ok(m.includes('Never paste a private key'));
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
