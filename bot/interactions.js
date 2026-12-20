// Veilpay Discord interactions endpoint (HTTP webhook mode).
//
// Why: the gateway login needs the raw bot token on the host. The
// Secure Vault surrogate cannot be read back, so gateway mode cannot
// run automatically. Discord's Interactions Endpoint URL mode needs
// NO bot token to answer interactions: Discord POSTs each slash
// command / button tap / modal submit to this HTTPS endpoint, signed
// with the application's Ed25519 key. We verify the signature with
// the public key (public information, safe to store) and answer in
// the HTTP response itself. The bot token is only needed for REST
// calls such as registering commands, which the Secure Vault
// connector already does.
//
// Run: DISCORD_PUBLIC_KEY=<hex> node interactions.js
// Then set the public HTTPS URL as Interactions Endpoint URL in the
// Developer Portal (or PATCH /applications/@me). Discord verifies by
// sending a signed PING (type 1); we must answer {type:1}.
import {createServer} from 'node:http';
import {createPublicKey,verify} from 'node:crypto';
import {createStore} from './store.js';
import {
  handlePay,handlePayAsync,handlePayHistory,handlePayAttachTx,handlePrivacy,handleWallet,handleTrack,handleStatus,
  handleTemplateSave,handleTemplateList,handleTemplateShow,handleTemplateUse,handleTemplateUseAsync,
  handleTemplateDelete,handleAlertsSet,handleAlertsTest,handleAlertsStatus,handleWalletGenerate,handleWalletImport,handleWalletBalance,handleWalletExport,handleWalletDelete,handleWalletSend,handleWalletList,handleWalletSwitch,handleWalletReceive,handleWalletHistory,handleGas,handleWalletSettings,handleWalletBackup,handleWalletRestore,handleWalletBatch,handleWalletSwap,handlePriceAlert,handleScheduleAdd,handleScheduleList,handleScheduleExecute,handleWalletAddToken,
  handleAlertsOff
} from './commands.js';
import {
  mainMenu,sectionMenu,resultScreen,MODALS,routeButton,routeModal,
  COMMAND_SECTION
} from './menu.js';

// Application public key (verify_key) for Veilpay. Public by design:
// Discord publishes it so endpoints can verify signatures.
export const DEFAULT_PUBLIC_KEY =
  'b2c79f9f92f32aa9c67076503fab81c665be124907610f0f43897c7e07d725de';

const EPHEMERAL = 64;

// Raw 32-byte Ed25519 public key -> KeyObject via SPKI DER prefix.
export function publicKeyFromHex(hex) {
  const der = Buffer.concat([
    Buffer.from('302a300506032b6570032100', 'hex'),
    Buffer.from(hex, 'hex'),
  ]);
  return createPublicKey({key: der, format: 'der', type: 'spki'});
}

export function verifySignature(publicKeyHex, signatureHex, timestamp, rawBody) {
  try {
    return verify(
      null,
      Buffer.concat([Buffer.from(String(timestamp)), rawBody]),
      publicKeyFromHex(publicKeyHex),
      Buffer.from(signatureHex, 'hex'),
    );
  } catch {
    return false;
  }
}

const TITLES = {
  pay:'💸 Private payment sent','pay-history':'🧾 Payment history','pay-tx':'🧾 Payment updated',status:'🔎 Order status',track:'🔎 Tracking order',
  'template-save':'🗂️ Template saved','template-list':'🗂️ Your templates',
  'template-show':'🗂️ Template','template-use':'💸 Template payment sent',
  'template-delete':'🗂️ Template deleted','alerts-set':'🔔 Alerts set',
  'alerts-test':'🔔 Test alert','alerts-status':'🔔 Alert status',
  'alerts-off':'🔔 Alerts off',privacy:'🛡️ Privacy',wallet:'👛 Wallet','wallet-generate':'👛 Wallet created','wallet-import':'👛 Wallet imported','wallet-balance':'👛 Balance','wallet-send':'👛 Sent','wallet-export':'👛 Export','wallet-delete':'👛 Deleted','wallet-add-token':'🪙 Token added'
};

async function runCommand(store, command, userId, opt = {}) {
  switch (command) {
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
    case 'wallet-list': return handleWalletList(store,userId);
    case 'wallet-switch': return handleWalletSwitch(store,userId,opt);
    case 'wallet-receive': return handleWalletReceive(store,userId);
    case 'wallet-history': return handleWalletHistory(store,userId);
    case 'wallet-batch': return handleWalletBatch(store,userId,opt);
    case 'wallet-swap': return handleWalletSwap(store,userId,opt);
    case 'wallet-settings': return handleWalletSettings(store,userId,opt);
    case 'wallet-backup': return handleWalletBackup(store,userId,opt);
    case 'wallet-restore': return handleWalletRestore(store,userId,opt);
    case 'gas': return handleGas();
    case 'price': return handlePriceAlert(store,userId,opt);
    case 'schedule-add': return handleScheduleAdd(store,userId,opt);
    case 'schedule-list': return handleScheduleList(store,userId);
    case 'schedule-execute': return handleScheduleExecute(store,userId,opt);
    case 'track': return handleTrack(store, userId, opt);
    case 'status': return handleStatus(store, userId, opt);
    case 'template-save': return handleTemplateSave(store, userId, opt);
    case 'template-list': return handleTemplateList(store, userId);
    case 'template-show': return handleTemplateShow(store, userId, opt);
    case 'template-use': return handleTemplateUseAsync(store, userId, {...opt, token: opt.token || 'USDT'});
    case 'template-delete': return handleTemplateDelete(store, userId, opt);
    case 'alerts-set': return handleAlertsSet(store, userId, opt);
    case 'alerts-test': return handleAlertsTest(store, userId);
    case 'alerts-status': return handleAlertsStatus(store, userId);
    case 'alerts-off': return handleAlertsOff(store, userId);
    default: return {ok:false, message:'Unknown command.'};
  }
}

function resultPayload(command, result) {
  const title = (TITLES[command] || 'Veilpay') + (result.ok ? '' : ' — check input');
  return resultScreen(title, result.message, COMMAND_SECTION[command], result.image);
}

// Interaction response types: 1 PONG, 4 message, 7 update message,
// 9 modal. Flags 64 = ephemeral (only the tapper sees it).
const pong = () => ({type: 1});
const message = payload => ({type: 4, data: {...payload, flags: EPHEMERAL}});
const update = payload => ({type: 7, data: payload});
const modalResponse = data => ({type: 9, data});
// Discord requires an ack within 3s. Slow commands (RPC, webhook,
// price) defer first, then edit the original message through the
// interaction webhook (interaction token, no bot token needed).
const SLOW = new Set(['pay','template-use','wallet-add-token','status','pay-tx','alerts-set','alerts-test','wallet-generate',
  'wallet-import','wallet-balance','wallet-send','wallet-history',
  'wallet-batch','wallet-swap','gas','price','schedule-execute']);
export const isSlow = c => SLOW.has(c);

// Dedupe + double-click lock. Discord can redeliver an interaction,
// and an impatient double-tap creates two interactions: without this
// a private payment could execute twice. Same interaction id is
// acked without re-running; a second tap of a mutating command while
// the first is still in flight gets a "still processing" ephemeral.
const seenInteractions = new Map(); // id -> timestamp
const inFlight = new Map(); // userId:command -> timestamp
const LOCKED = new Set(['pay','template-use','wallet-send','wallet-batch',
  'wallet-swap','schedule-execute','wallet-generate','wallet-import',
  'wallet-delete','wallet-add-token','pay-tx','alerts-set','alerts-test']);
export function _resetInteractionGuards() {
  seenInteractions.clear(); inFlight.clear();
}
function isDuplicate(interaction) {
  const id = interaction.id;
  if (!id) return false;
  const now = Date.now();
  for (const [k, t] of seenInteractions)
    if (now - t > 15 * 60 * 1000) seenInteractions.delete(k);
  if (seenInteractions.has(id)) return true;
  seenInteractions.set(id, now);
  return false;
}
const busyMessage = () => message(resultScreen('⏳ Still processing',
  'Your previous tap is still running. Wait for it to finish, do not tap again.'));
function acquireLock(userId, command) {
  if (!LOCKED.has(command)) return true;
  const key = userId + ':' + command;
  if (inFlight.has(key)) return false;
  inFlight.set(key, Date.now());
  return true;
}
const releaseLock = (userId, command) =>
  inFlight.delete(userId + ':' + command);
async function editOriginal(interaction, payload, fetchFn = fetch) {
  const url = `https://discord.com/api/v10/webhooks/${interaction.application_id}/${interaction.token}/messages/@original`;
  // Timeout + one retry: a hung followup edit leaves the user staring
  // at "thinking..." forever, which reads as a dead bot.
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetchFn(url, {method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000)});
      if (!r.ok) throw new Error('followup ' + r.status);
      return;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}
function defer(store, interaction, command, userId, opt, fromMessage, fetchFn) {
  // Fire and forget after the ack is sent by the HTTP handler.
  setImmediate(async () => {
    try {
      const result = await runCommand(store, command, userId, opt);
      await editOriginal(interaction, resultPayload(command, result), fetchFn);
    } catch (e) {
      console.error('Deferred failed:', command, e.message);
      try { await editOriginal(interaction,
        resultScreen('⚠️ Something failed', 'Try again in a moment.'), fetchFn); }
      catch {}
    } finally { releaseLock(userId, command); }
  });
  return fromMessage ? {type: 6} : {type: 5, data: {flags: EPHEMERAL}};
}
const walletCtx = (store, userId) => {
  const w = store.getWallet ? store.getWallet(userId) : null;
  return {hasWallet: !!w, address: w?.address};
};

export async function handleInteraction(store, interaction, fetchFn = fetch) {
  const userId = interaction.member?.user?.id || interaction.user?.id || 'unknown';

  // PING: Discord endpoint verification.
  if (interaction.type === 1) return pong();

  // Redelivered interaction: ack, never execute twice.
  if (isDuplicate(interaction))
    return interaction.type === 3 ? {type: 6}
      : {type: 5, data: {flags: EPHEMERAL}};

  // Slash command.
  if (interaction.type === 2) {
    const sub = interaction.data?.options?.[0];
    const name = sub?.name;
    if (name === 'menu') return message(mainMenu());
    if (name === 'help') return message(sectionMenu('help'));
    if (name === 'wallet') return message(sectionMenu('wallet', walletCtx(store, userId)));
    if (MODALS[name]) return modalResponse(MODALS[name]());
    const opt = {};
    for (const o of sub?.options || []) opt[o.name] = o.value;
    opt.agent = opt.agent || 'Agent';
    opt.cap = opt.cap ?? 100;
    if (!acquireLock(userId, name)) return busyMessage();
    if (isSlow(name) && interaction.token && interaction.application_id)
      return defer(store, interaction, name, userId, opt, false, fetchFn);
    try {
      const result = await runCommand(store, name, userId, opt);
      return message(resultPayload(name, result));
    } finally { releaseLock(userId, name); }
  }

  // Button tap: update the same ephemeral message in place.
  if (interaction.type === 3) {
    const {action, section, modal, command} =
      routeButton(interaction.data?.custom_id);
    if (action === 'modal') return modalResponse(MODALS[modal]());
    if (action === 'show')
      return update(section === 'menu' ? mainMenu() : sectionMenu(section, walletCtx(store, userId)));
    if (!acquireLock(userId, command)) return busyMessage();
    if (isSlow(command) && interaction.token && interaction.application_id)
      return defer(store, interaction, command, userId, {}, true, fetchFn);
    try {
      const result = await runCommand(store, command, userId);
      return update(resultPayload(command, result));
    } finally { releaseLock(userId, command); }
  }

  // Modal submit.
  if (interaction.type === 5) {
    const command = routeModal(interaction.data?.custom_id);
    if (!command) return message(mainMenu());
    const opt = {};
    for (const row of interaction.data?.components || [])
      for (const c of row.components || [])
        opt[c.custom_id] = typeof c.value === 'string' ? c.value.trim() : c.value;
    for (const k of command==='wallet-send'?['cap']:['amount','cap']) {
      const v = parseFloat(opt[k]);
      opt[k] = Number.isFinite(v) ? v : (k === 'cap' ? 100 : NaN);
    }
    opt.agent = opt.agent || 'Agent';
    if (!acquireLock(userId, command)) return busyMessage();
    // Modal submit slow path MUST ack type 5 (deferred ephemeral
    // message), never type 6: with type 6 Discord shows
    // "didn't respond in time" for modal submits and the followup
    // edit lands on the source message instead of a fresh result.
    if (isSlow(command) && interaction.token && interaction.application_id)
      return defer(store, interaction, command, userId, opt,
        false, fetchFn);
    try {
      const result = await runCommand(store, command, userId, opt);
      return message(resultPayload(command, result));
    } finally { releaseLock(userId, command); }
  }

  return message(resultScreen('⚠️ Unsupported', 'This interaction type is not handled yet.'));
}

export function createInteractionsServer({publicKeyHex, store}) {
  return createServer((req, res) => {
    const send = (code, obj) => {
      res.writeHead(code, {'Content-Type': 'application/json'});
      res.end(JSON.stringify(obj));
    };
    if (req.method === 'GET' && req.url === '/health')
      return send(200, {ok: true, service: 'veilpay-interactions'});
    // Full health: also prove outbound egress works. The VM egress
    // proxy credential is bound to the launching exec session, so a
    // bot started by systemd can receive interactions but every
    // outbound fetch (RPC/Hinkal/Discord followup) is cancelled and
    // deferred replies stick on "thinking...". Health watchers must
    // check this and relaunch the bot from an exec session if false.
    if (req.method === 'GET' && req.url === '/health/full') {
      fetch('https://discord.com/api/v10/gateway',
        {signal: AbortSignal.timeout(8000)})
        .then(r => send(r.ok ? 200 : 502,
          {ok: r.ok, service: 'veilpay-interactions', outbound: r.status}))
        .catch(e => send(502, {ok: false,
          service: 'veilpay-interactions', outbound: String(e.cause?.code || e.message)}));
      return;
    }
    if (req.method !== 'POST') return send(404, {error: 'not found'});
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', async () => {
      const raw = Buffer.concat(chunks);
      const signature = req.headers['x-signature-ed25519'];
      const timestamp = req.headers['x-signature-timestamp'];
      if (!signature || !timestamp ||
          !verifySignature(publicKeyHex, signature, timestamp, raw))
        return send(401, {error: 'invalid request signature'});
      let interaction;
      try { interaction = JSON.parse(raw.toString('utf8')); }
      catch { return send(400, {error: 'invalid json'}); }
      try {
        send(200, await handleInteraction(store, interaction));
      } catch (e) {
        // Never log option values: webhook URLs are secret.
        console.error('Interaction failed:', interaction.type, e.message);
        send(200, message(resultScreen('⚠️ Something failed', e.message)));
      }
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const publicKeyHex = process.env.DISCORD_PUBLIC_KEY || DEFAULT_PUBLIC_KEY;
  const port = Number(process.env.PORT || 8787);
  const store = createStore(
    process.env.VEILPAY_BOT_DATA ||
    new URL('./data.json', import.meta.url).pathname);
  createInteractionsServer({publicKeyHex, store})
    .listen(port, '127.0.0.1', () =>
      console.log(`Veilpay interactions endpoint on 127.0.0.1:${port} (no bot token needed)`));
}
