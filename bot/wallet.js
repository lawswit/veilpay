// Wallet logic for Discord. Private keys are NEVER requested in Discord.
// Two safe paths:
// 1. Link existing wallet: sign a one-time message in the Veilpay web app.
//    The bot stores only the public address and proof signature.
// 2. Generate a fresh treasury wallet: keys are created client-side in the
//    web app, encrypted with a user passphrase, and never sent to Discord.
//    The bot stores only the public address. Funding is a normal transfer.
export function linkChallenge(discordUserId,nonce){
  return `Link Veilpay wallet\nDiscord user: ${discordUserId}\nNonce: ${nonce}`;
}
export function validateLinkedWallet({address,signature}){
  return /^0x[0-9a-fA-F]{40}$/.test(address||'')&&/^0x[0-9a-fA-F]{130}$/.test(signature||'');
}
export function walletOptions(){
  return [
   {id:'link',label:'Link existing wallet',detail:'Sign once in Veilpay web app. Bot stores public address only.'},
   {id:'generate',label:'Generate treasury wallet',detail:'Keys created and encrypted in your browser. Fund it with a normal transfer. Bot stores public address only.'},
   {id:'watch',label:'Watch-only',detail:'Track an address and prepare batches. Signing always happens in your wallet.'}];
}
export const NEVER=[
 'Never paste a private key or seed phrase in Discord',
 'Bot never custodies funds',
 'Every deposit is signed in the operator wallet',
 'Payroll replies are ephemeral'];
