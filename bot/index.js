// Veilpay Discord bot entry point.
// Token comes from the environment only (host secret manager or a local
// .env file with chmod 600). Never paste it in chat, never commit it.
//
// Navigation is Telegram-style: /veilpay menu opens an ephemeral embed
// with inline buttons; taps update that same private message in place,
// inputs open modals, and every screen has a Back button. Slash
// subcommands keep working for power users.
import {Client,GatewayIntentBits,REST,Routes} from 'discord.js';
import {createStore} from './store.js';
import {
 commands,handlePay,handlePayAsync,handlePayHistory,handlePayAttachTx,handlePrivacy,handleWallet,handleTrack,handleStatus,
 handleTemplateSave,handleTemplateList,handleTemplateShow,handleTemplateUse,handleTemplateUseAsync,
 handleTemplateDelete,handleAlertsSet,handleAlertsTest,handleAlertsStatus,handleWalletGenerate,handleWalletImport,handleWalletBalance,handleWalletExport,handleWalletDelete,handleWalletSend,
 handleAlertsOff
} from './commands.js';
import {
 mainMenu,sectionMenu,resultScreen,MODALS,routeButton,routeModal,
 COMMAND_SECTION
} from './menu.js';

const token=process.env.DISCORD_TOKEN;
const clientId=process.env.DISCORD_CLIENT_ID;
const guildId=process.env.DISCORD_GUILD_ID||'';
if(!token||!clientId){
  console.error('Set DISCORD_TOKEN and DISCORD_CLIENT_ID in the environment. Never commit them.');
  process.exit(1);
}

const store=createStore(process.env.VEILPAY_BOT_DATA||new URL('./data.json',import.meta.url).pathname);

const rest=new REST({version:'10'}).setToken(token);
const route=guildId?
  Routes.applicationGuildCommands(clientId,guildId):
  Routes.applicationCommands(clientId);
await rest.put(route,{body:commands});
console.log('Slash commands registered'+(guildId?' for guild '+guildId:' globally')+'.');

const client=new Client({intents:[GatewayIntentBits.Guilds]});

const TITLES={
 pay:'💸 Private payment sent','pay-history':'🧾 Payment history','pay-tx':'🧾 Payment updated',status:'🔎 Order status',track:'🔎 Tracking order',
 'template-save':'🗂️ Template saved','template-list':'🗂️ Your templates',
 'template-show':'🗂️ Template','template-use':'💸 Template payment sent',
 'template-delete':'🗂️ Template deleted','alerts-set':'🔔 Alerts set',
 'alerts-test':'🔔 Test alert','alerts-status':'🔔 Alert status',
 'alerts-off':'🔔 Alerts off',privacy:'🛡️ Privacy',wallet:'👛 Wallet','wallet-generate':'👛 Wallet created','wallet-import':'👛 Wallet imported','wallet-balance':'👛 Balance','wallet-send':'👛 Sent','wallet-export':'👛 Export','wallet-delete':'👛 Deleted','wallet-add-token':'🪙 Token added'
};

// One dispatcher for slash, button, and modal paths so behaviour and
// per-user isolation are identical however the user navigates.
async function runCommand(command,userId,opt={}){
  switch(command){
    case 'pay': return handlePayAsync(store,userId,opt);
    case 'pay-history': return handlePayHistory(store,userId);
    case 'pay-tx': return handlePayAttachTx(store,userId,opt);
    case 'privacy': return handlePrivacy();
    case 'wallet': return handleWallet();
    case 'wallet-generate': return handleWalletGenerate(store,userId,opt);
    case 'wallet-import': return handleWalletImport(store,userId,opt);
    case 'wallet-balance': return handleWalletBalance(store,userId);
    case 'wallet-send': return handleWalletSend(store,userId,opt);
    case 'wallet-add-token': return handleWalletAddToken(store,userId,opt);
    case 'wallet-export': return handleWalletExport(store,userId,opt);
    case 'wallet-delete': return handleWalletDelete(store,userId,opt);
    case 'track': return handleTrack(store,userId,opt);
    case 'status': return handleStatus(store,userId,opt);
    case 'template-save': return handleTemplateSave(store,userId,opt);
    case 'template-list': return handleTemplateList(store,userId);
    case 'template-show': return handleTemplateShow(store,userId,opt);
    case 'template-use': return handleTemplateUseAsync(store,userId,{...opt,token:opt.token||'USDT'});
    case 'template-delete': return handleTemplateDelete(store,userId,opt);
    case 'alerts-set': return handleAlertsSet(store,userId,opt);
    case 'alerts-test': return handleAlertsTest(store,userId);
    case 'alerts-status': return handleAlertsStatus(store,userId);
    case 'alerts-off': return handleAlertsOff(store,userId);
    default: return {ok:false,message:'Unknown command.'};
  }
}

function resultPayload(command,result){
  const title=(TITLES[command]||'Veilpay')+(result.ok?'':' — check input');
  return resultScreen(title,result.message,COMMAND_SECTION[command],result.image);
}

async function fail(interaction,context,e){
  // Never log option values: webhook URLs and payroll details are secret.
  console.error('Interaction failed:',context,e.message);
  const payload=resultScreen('⚠️ Something failed',e.message);
  try{
    if(interaction.deferred||interaction.replied)
      await interaction.editReply(payload);
    else if(interaction.isMessageComponent())
      await interaction.update(payload);
    else
      await interaction.reply({...payload,ephemeral:true});
  }catch{/* interaction expired; nothing safe left to do */}
}

client.on('interactionCreate',async interaction=>{
  const userId=interaction.user.id;
  try{
    // --- Slash commands ---
    if(interaction.isChatInputCommand()){
      if(interaction.commandName!=='veilpay')return;
      const sub=interaction.options.getSubcommand();
      if(sub==='menu')
        return interaction.reply({...mainMenu(),ephemeral:true});
      if(sub==='help')
        return interaction.reply({...sectionMenu('help'),ephemeral:true});
      if(sub==='wallet')
        return interaction.reply({...sectionMenu('wallet',{hasWallet:!!store.getWallet(userId),address:store.getWallet(userId)?.address}),ephemeral:true});
      if(MODALS[sub])
        return interaction.showModal(MODALS[sub]());
      const opt={
        recipient:interaction.options.getString('recipient'),
        amount:interaction.options.getNumber('amount'),
        agent:interaction.options.getString('agent')||'Agent',
        order:interaction.options.getString('order'),
        tx:interaction.options.getString('tx')||'',
        token:interaction.options.getString('token')||'',
        name:interaction.options.getString('name'),contract:interaction.options.getString('contract')||'',
        recipients:interaction.options.getString('recipients'),
        cap:interaction.options.getNumber('cap')??100,
        webhook:interaction.options.getString('webhook'),
        wallet:interaction.options.getString('wallet'),password:'',key:'',to:''
      };
      await interaction.deferReply({ephemeral:true});
      const result=await runCommand(sub,userId,opt);
      return interaction.editReply(resultPayload(sub,result));
    }

    // --- Buttons: update the same ephemeral message in place ---
    if(interaction.isButton()){
      const {action,section,modal,command}=routeButton(interaction.customId);
      if(action==='modal')
        return interaction.showModal(MODALS[modal]());
      if(action==='show')
        return interaction.update(section==='menu'?mainMenu():sectionMenu(section,{hasWallet:!!store.getWallet(userId),address:store.getWallet(userId)?.address}));
      await interaction.deferUpdate();
      const result=await runCommand(command,userId);
      return interaction.editReply(resultPayload(command,result));
    }

    // --- Modal submits ---
    if(interaction.isModalSubmit()){
      const command=routeModal(interaction.customId);
      if(!command)
        return interaction.reply({...mainMenu(),ephemeral:true});
      const get=id=>{
        try{return interaction.fields.getTextInputValue(id).trim();}
        catch{return '';}
      };
      const num=id=>{
        const v=parseFloat(get(id));
        return Number.isFinite(v)?v:null;
      };
      const opt={
        recipient:get('recipient'),amount:command==='wallet-send'?get('amount'):num('amount'),
        agent:get('agent')||'Agent',order:get('order'),tx:get('tx'),
        token:get('token'),name:get('name'),recipients:get('recipients'),contract:get('contract'),
        cap:num('cap')??100,webhook:get('webhook'),wallet:get('wallet'),confirm:get('confirm'),key:get('key'),to:get('to'),name:get('name'),number:get('number'),total:get('total'),direction:get('direction'),whitelist:get('whitelist'),dailyLimit:get('dailyLimit'),backup:get('backup'),target:get('target'),date:get('date'),recipients:get('recipients')
      };
      if(command==='pay'&&opt.amount===null)
        opt.amount=NaN; // validateBatch reports it cleanly
      // Modal opened from a button updates that message; otherwise
      // answer with a fresh ephemeral reply.
      if(interaction.isFromMessage()){
        await interaction.deferUpdate();
        const result=await runCommand(command,userId,opt);
        return interaction.editReply(resultPayload(command,result));
      }
      await interaction.deferReply({ephemeral:true});
      const result=await runCommand(command,userId,opt);
      return interaction.editReply(resultPayload(command,result));
    }
  }catch(e){
    await fail(interaction,interaction.customId||interaction.commandName||'unknown',e);
  }
});

client.once('ready',()=>console.log('Veilpay bot logged in as '+client.user.tag));
await client.login(token);
