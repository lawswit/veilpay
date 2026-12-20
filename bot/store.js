// Per-user JSON store for the Veilpay Discord bot.
// Templates, tracked orders, and alert webhooks are keyed by Discord user
// id, so one user never sees or edits another user's data. The file lives
// on the bot host only; webhook URLs inside it are secrets and must never
// be echoed back into a channel or committed to git.
import {readFileSync,writeFileSync,renameSync,mkdirSync,existsSync} from 'node:fs';
import {dirname} from 'node:path';

export function createStore(file){
  let data={users:{}};
  if(file&&existsSync(file)){
    try{data=JSON.parse(readFileSync(file,'utf8'));}catch{data={users:{}};}
  }
  if(!data.users)data.users={};
  function save(){
    if(!file)return;
    mkdirSync(dirname(file),{recursive:true});
    const tmp=file+'.tmp';
    writeFileSync(tmp,JSON.stringify(data,null,2),{mode:0o600});
    renameSync(tmp,file);
  }
  function user(id){
    if(!data.users[id])data.users[id]={templates:{},orders:{},alerts:null};
    const u=data.users[id];
    if(!u.wallets)u.wallets=u.wallet?[u.wallet]:[];
    if(u.activeWallet===undefined)u.activeWallet=0;
    if(!u.history)u.history=[];
    if(!u.payments)u.payments=[];
    if(!u.schedules)u.schedules=[];
    if(!u.settings)u.settings={whitelist:[],dailyLimit:null};
    if(!u.customTokens)u.customTokens=[];
    return u;
  }
  return {
    getUser:id=>structuredClone(user(id)),
    saveTemplate(id,name,template){user(id).templates[name]=template;save();},
    getTemplate(id,name){return user(id).templates[name]||null;},
    listTemplates(id){return Object.keys(user(id).templates).sort();},
    deleteTemplate(id,name){
      const existed=name in user(id).templates;
      delete user(id).templates[name];save();return existed;
    },
    saveOrder(id,order){user(id).orders[order.orderId]=order;save();},
    getOrder(id,orderId){return user(id).orders[orderId]||null;},
    listOrders(id){return Object.values(user(id).orders);},
    updateOrder(id,orderId,patch){
      const o=user(id).orders[orderId];if(!o)return null;
      Object.assign(o,patch);save();return o;
    },
    setAlerts(id,alerts){user(id).alerts=alerts;save();},
    getAlerts(id){return user(id).alerts||null;},
    clearAlerts(id){user(id).alerts=null;save();},
    setWallet(id,wallet){const u=user(id);u.wallets.push(wallet);u.activeWallet=u.wallets.length-1;save();},
    getWallet(id){const u=user(id);return u.wallets[u.activeWallet]||null;},
    clearWallet(id){const u=user(id);u.wallets.splice(u.activeWallet,1);u.activeWallet=0;save();},
    replaceWallet(id,wallet){const u=user(id);u.wallets[u.activeWallet]=wallet;save();},
    listWallets(id){return user(id).wallets;},
    setActiveWallet(id,index){const u=user(id);if(!u.wallets[index])return false;u.activeWallet=index;save();return true;},
    addHistory(id,item){const u=user(id);u.history.unshift(item);u.history=u.history.slice(0,50);save();},
    addPayment(id,item){const u=user(id);u.payments.unshift(item);u.payments=u.payments.slice(0,50);save();return u.payments.length;},
    listPayments(id){return user(id).payments;},
    updatePayment(id,index,patch){const u=user(id);const p=u.payments[index];if(!p)return null;Object.assign(p,patch);save();return p;},
    listHistory(id){return user(id).history;},
    getSettings(id){return user(id).settings;},
    setSettings(id,settings){user(id).settings=settings;save();},
    addSchedule(id,item){user(id).schedules.push(item);save();},
    listSchedules(id){return user(id).schedules;},
    deleteSchedule(id,index){const u=user(id);if(!u.schedules[index])return false;u.schedules.splice(index,1);save();return true;},
    listCustomTokens(id){return user(id).customTokens;},
    addCustomToken(id,token){const u=user(id);
      const i=u.customTokens.findIndex(t=>t.address.toLowerCase()===token.address.toLowerCase());
      if(i>=0)u.customTokens[i]=token;else u.customTokens.push(token);
      u.customTokens=u.customTokens.slice(0,20);save();return token;},
    setPriceAlert(id,alert){user(id).priceAlert=alert;save();},
    getPriceAlert(id){return user(id).priceAlert||null;}
  };
}
