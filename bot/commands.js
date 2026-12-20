import {validateBatch,batchTotal,privacyReport} from '../src/lib/payroll.js';
export const commands=[
 {name:'veilpay',description:'Private agent payroll on BNB Chain',
  options:[
   {name:'pay',description:'Prepare a private payroll batch',type:1,options:[
    {name:'recipient',description:'Recipient wallet address',type:3,required:true},
    {name:'amount',description:'Amount to pay',type:10,required:true},
    {name:'agent',description:'Agent or contractor name',type:3,required:false}]},
   {name:'privacy',description:'Show what stays private',type:1},
   {name:'wallet',description:'Link or generate a treasury wallet safely',type:1},
   {name:'status',description:'Check a private send order',type:1,options:[
    {name:'order',description:'Order ID',type:3,required:true}]}]}];
export function handlePay({recipient,amount,agent='Agent'}){
 const batch=[{name:agent,address:recipient,amount}];
 const errors=validateBatch(batch);
 if(errors.length)return {ok:false,message:errors.join('\n')};
 return {ok:true,batch,total:batchTotal(batch),
  message:`Private payroll prepared for ${agent}. Total ${batchTotal(batch)}. Open Veilpay to sign the BNB Chain deposit with your wallet. No keys are handled by this bot.`};
}
export function handlePrivacy(){
 const p=privacyReport([]);
 return {ok:true,message:'Private: '+p.staysPrivate.join(', ')+'.\nSelective disclosure: '+p.selectivelyDisclosable.join(', ')+'.'};
}
import {walletOptions,NEVER} from './wallet.js';
export function handleWallet(){
 return {ok:true,message:walletOptions().map(o=>`${o.label}: ${o.detail}`).join('\n')+'\n'+NEVER.join('\n')};
}
