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
    return data.users[id];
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
    clearAlerts(id){user(id).alerts=null;save();}
  };
}
