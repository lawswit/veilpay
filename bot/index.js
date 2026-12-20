import {Client,GatewayIntentBits,REST,Routes,SlashCommandBuilder} from 'discord.js';
import {commands,handlePay,handlePrivacy,handleWallet,handleImportKey,handleExportKey} from './commands.js';
const token=process.env.DISCORD_TOKEN;
const clientId=process.env.DISCORD_CLIENT_ID;
if(!token||!clientId){console.error('Set DISCORD_TOKEN and DISCORD_CLIENT_ID. Never commit them.');process.exit(1);}
const rest=new REST({version:'10'}).setToken(token);
await rest.put(Routes.applicationCommands(clientId),{body:commands});
const client=new Client({intents:[GatewayIntentBits.Guilds]});
client.on('interactionCreate',async interaction=>{
 if(!interaction.isChatInputCommand()||interaction.commandName!=='veilpay')return;
 const sub=interaction.options.getSubcommand();
 if(sub==='pay'){
  const result=handlePay({recipient:interaction.options.getString('recipient'),
   amount:interaction.options.getNumber('amount'),
   agent:interaction.options.getString('agent')||'Agent'});
  await interaction.reply({content:result.message,ephemeral:true});
 }else if(sub==='wallet'){
  await interaction.reply({content:handleWallet().message,ephemeral:true});
 }else if(sub==='import-key'){
  await interaction.reply({content:handleImportKey().message,ephemeral:true});
 }else if(sub==='export-key'){
  await interaction.reply({content:handleExportKey().message,ephemeral:true});
 }else if(sub==='privacy'){
  await interaction.reply({content:handlePrivacy().message,ephemeral:true});
 }else if(sub==='status'){
  await interaction.reply({content:'Order status checks run in the Veilpay app after wallet authorization.',ephemeral:true});
 }
});
client.login(token);
