// Veilpay Discord bot entry point.
// Token comes from the environment only (host secret manager or a local
// .env file with chmod 600). Never paste it in chat, never commit it.
import {Client,GatewayIntentBits,REST,Routes} from 'discord.js';
import {createStore} from './store.js';
import {
 commands,handlePay,handlePrivacy,handleWallet,handleTrack,handleStatus,
 handleTemplateSave,handleTemplateList,handleTemplateShow,handleTemplateUse,
 handleTemplateDelete,handleAlertsSet,handleAlertsTest,handleAlertsStatus,
 handleAlertsOff
} from './commands.js';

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

client.on('interactionCreate',async interaction=>{
  if(!interaction.isChatInputCommand()||interaction.commandName!=='veilpay')return;
  const sub=interaction.options.getSubcommand();
  const userId=interaction.user.id;
  const opt={
    recipient:interaction.options.getString('recipient'),
    amount:interaction.options.getNumber('amount'),
    agent:interaction.options.getString('agent')||'Agent',
    order:interaction.options.getString('order'),
    tx:interaction.options.getString('tx')||'',
    token:interaction.options.getString('token')||'',
    name:interaction.options.getString('name'),
    recipients:interaction.options.getString('recipients'),
    cap:interaction.options.getNumber('cap')??100,
    webhook:interaction.options.getString('webhook'),
    wallet:interaction.options.getString('wallet')
  };
  try{
    await interaction.deferReply({ephemeral:true});
    let result;
    switch(sub){
      case 'pay': result=handlePay(opt); break;
      case 'privacy': result=handlePrivacy(); break;
      case 'wallet': result=handleWallet(); break;
      case 'track': result=handleTrack(store,userId,opt); break;
      case 'status': result=await handleStatus(store,userId,opt); break;
      case 'template-save': result=handleTemplateSave(store,userId,opt); break;
      case 'template-list': result=handleTemplateList(store,userId); break;
      case 'template-show': result=handleTemplateShow(store,userId,opt); break;
      case 'template-use': result=handleTemplateUse(store,userId,{...opt,token:opt.token||'USDT'}); break;
      case 'template-delete': result=handleTemplateDelete(store,userId,opt); break;
      case 'alerts-set': result=await handleAlertsSet(store,userId,opt); break;
      case 'alerts-test': result=await handleAlertsTest(store,userId); break;
      case 'alerts-status': result=handleAlertsStatus(store,userId); break;
      case 'alerts-off': result=handleAlertsOff(store,userId); break;
      default: result={ok:false,message:'Unknown command.'};
    }
    await interaction.editReply({content:result.message.slice(0,2000)});
  }catch(e){
    // Never log option values: webhook URLs and payroll details are secret.
    console.error('Command failed:',sub,e.message);
    const msg='Something failed: '+e.message;
    if(interaction.deferred||interaction.replied)
      await interaction.editReply({content:msg}).catch(()=>{});
    else
      await interaction.reply({content:msg,ephemeral:true}).catch(()=>{});
  }
});

client.once('ready',()=>console.log('Veilpay bot logged in as '+client.user.tag));
await client.login(token);
