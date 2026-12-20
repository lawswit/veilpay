// Telegram-style button navigation for the Veilpay Discord bot.
// Pure payload builders (plain Discord API objects) so navigation can be
// unit-tested with mocks, no token and no network. Every screen is sent
// ephemeral by index.js; buttons update the same private message in
// place, exactly like a Telegram inline keyboard, and every section has
// a Back button to the main menu. Inputs open modals, never chat text.

export const APP_URL = 'https://lawswit.github.io/veilpay/';
const AMBER = 0xf0b90b;

// Button styles: 1 primary, 2 secondary, 3 success, 4 danger, 5 link.
const btn = (id, label, style = 2, emoji) => ({
  type: 2, style, label, custom_id: `veilpay:${id}`,
  ...(emoji ? { emoji: { name: emoji } } : {}),
});
const linkBtn = (label, url) => ({ type: 2, style: 5, label, url });
const row = (...components) => ({ type: 1, components });
const backRow = () => row(btn('menu', '⬅ Back to menu', 2));

function screen({ title, description, fields, components }) {
  return {
    embeds: [{
      title, description, color: AMBER,
      ...(fields ? { fields } : {}),
      footer: { text: 'Veilpay · Private agent treasury on BNB Chain · Only you can see this' },
    }],
    components,
  };
}

export function mainMenu() {
  return screen({
    title: '🕶️ Veilpay',
    description:
      '**Pay agents. Reveal nothing.**\n' +
      'Private payments on BNB Chain. Tap a button.',
    components: [
      row(btn('wallet', 'Wallet', 3, '👛'), btn('pay', 'Pay', 1, '💸'),
          btn('status', 'Status', 1, '🔎')),
      row(btn('help', 'Help', 2, '❓'), linkBtn('Open Veilpay ↗', APP_URL)),
    ],
  });
}

const SECTIONS = {
  pay: () => screen({
    title: '💸 Pay',
    description:
      'Send a private payment automatically from your bot wallet. ' +
      'No app signing step: deposit, tx hash, and history are handled here.\n\n' +
      'One recipient, or many: `Name,0xAddress,amount; Name,0xAddress,amount`.',
    components: [
      row(btn('modal:pay', 'New payment', 3), btn('run:pay-history', 'History', 1)),
      backRow(),
    ],
  }),
  status: () => screen({
    title: '🔎 Order status',
    description:
      'Check a private send by order ID or deposit tx hash. The deposit ' +
      'is verified on BNB Chain; Hinkal withdrawal status is shown in ' +
      'the app after wallet authorization.',
    components: [
      row(btn('modal:status', 'Check status', 1), btn('modal:track', 'Track order', 2)),
      backRow(),
    ],
  }),
  templates: () => screen({
    title: '🗂️ Batch templates',
    description:
      'Save a recipient split once, reuse it every payroll run. ' +
      'Format: `Name,0xAddress,percent; Name,0xAddress,percent` ' +
      '(percents must total 100). Templates are private to you.',
    components: [
      row(btn('modal:template-save', 'New template', 3),
          btn('run:template-list', 'My templates', 1)),
      row(btn('modal:template-use', 'Use template', 1),
          btn('modal:template-delete', 'Delete', 4)),
      backRow(),
    ],
  }),
  alerts: () => screen({
    title: '🔔 Order alerts',
    description:
      'Get a Discord message when a tracked order completes or fails. ' +
      'Your webhook is bound to your wallet, stored only on the bot ' +
      'host, and never echoed back.',
    components: [
      row(btn('modal:alerts-set', 'Set webhook', 3),
          btn('run:alerts-test', 'Send test', 1)),
      row(btn('run:alerts-status', 'Alert status', 2),
          btn('run:alerts-off', 'Turn off', 4)),
      backRow(),
    ],
  }),
  wallet: (ctx = {}) => ctx.hasWallet ? screen({
    title: '👛 Wallet',
    description:
      (ctx.address ? '`' + ctx.address.slice(0, 6) + '…' + ctx.address.slice(-4) + '`\n' : '') +
      'Hot wallet: small funds only.',
    components: [
      row(btn('run:wallet-balance', 'Balance', 1),
          btn('run:wallet-receive', 'Receive', 1),
          btn('modal:wallet-send', 'Send', 3)),
      row(btn('modal:wallet-add-token', 'Add token', 2),
          btn('modal:wallet-export', 'Export', 2),
          btn('modal:wallet-delete', 'Delete', 4)),
      row(btn('menu', '⬅ Menu', 2)),
    ],
  }) : screen({
    title: '👛 Wallet',
    description: 'No wallet yet. Generate a new one or import yours.\n' +
      'No password needed. Hot wallet: small funds only.',
    components: [
      row(btn('modal:wallet-generate', 'Generate', 3),
          btn('modal:wallet-import', 'Import', 1)),
      row(btn('help', 'Help', 2), btn('menu', '⬅ Menu', 2)),
    ],
  }),
  help: () => screen({
    title: '❓ Help',
    description:
      '**Wallet** generate/import, then balance, receive, send.\n' +
      '**Pay** sends privately and automatically from your bot wallet. **Status** check an order.\n\n' +
      'Advanced tools stay on slash commands, not buttons.',
    components: [backRow()],
  }),
};

export function sectionMenu(section, ctx = {}) {
  const build = SECTIONS[section];
  return build ? build(ctx) : mainMenu();
}

// Result screen for a finished action, with a way back to its section
// and to the main menu so the user is never stranded.
export function resultScreen(title, message, section, image) {
  const nav = section && SECTIONS[section]
    ? row(btn(section, '⬅ Back', 2), btn('menu', 'Main menu', 1))
    : backRow();
  const payload = screen({
    title, description: String(message).slice(0, 4000), components: [nav],
  });
  if (image) payload.embeds[0].image = { url: image };
  return payload;
}

// --- Modals -------------------------------------------------------------
// Text input styles: 1 short, 2 paragraph.
const field = (id, label, { style = 1, required = true, placeholder, maxLength } = {}) =>
  row({
    type: 4, custom_id: id, label, style, required,
    ...(placeholder ? { placeholder } : {}),
    ...(maxLength ? { max_length: maxLength } : {}),
  });
const modal = (id, title, fields) =>
  ({ custom_id: `veilpay:modal:${id}`, title, components: fields });

export const MODALS = {
  pay: () => modal('pay', 'New private payment (auto-send)', [
    field('token', 'Token: BNB, USDT, USDC, WBNB, or 0x contract', { placeholder: 'USDT' }),
    field('recipient', 'Recipient 0x, or Name,0x,amount; Name,0x,amount',
      { style: 2, maxLength: 1000, placeholder: '0x…  OR  Research,0x…,5; Security,0x…,5' }),
    field('amount', 'Amount (single recipient only)', { required: false, placeholder: '10' }),
    field('agent', 'Agent name (single recipient)', { required: false, placeholder: 'Research Agent' }),
  ]),
  'pay-tx': () => modal('pay-tx', 'Add tx hash to payment', [
    field('number', 'Payment number (see History)', { placeholder: '1' }),
    field('tx', 'Deposit tx hash', { placeholder: '0x…' }),
  ]),
  status: () => modal('status', 'Check order status', [
    field('order', 'Order ID or deposit tx hash', { placeholder: 'UUID or 0x…' }),
  ]),
  track: () => modal('track', 'Track an order', [
    field('order', 'Order ID from Veilpay'),
    field('tx', 'Deposit tx hash', { required: false, placeholder: '0x…' }),
    field('token', 'Token symbol', { required: false, placeholder: 'USDT' }),
    field('amount', 'Batch amount', { required: false, placeholder: '0.01' }),
  ]),
  'template-save': () => modal('template-save', 'Save batch template', [
    field('name', 'Template name', { placeholder: 'core-team' }),
    field('recipients', 'Recipients: Name,0xAddress,percent; …',
      { style: 2, maxLength: 1000, placeholder: 'Research Agent,0x…,40; Security Agent,0x…,60' }),
  ]),
  'template-use': () => modal('template-use', 'Use batch template', [
    field('name', 'Template name'),
    field('cap', 'Budget cap', { required: false, placeholder: '100' }),
    field('token', 'Token symbol', { required: false, placeholder: 'USDT' }),
  ]),
  'template-delete': () => modal('template-delete', 'Delete batch template', [
    field('name', 'Template name'),
  ]),
  'wallet-generate': () => modal('wallet-generate', 'Generate wallet', [
    field('name', 'Wallet name', { required: false, placeholder: 'Main' }),
  ]),
  'wallet-switch': () => modal('wallet-switch', 'Switch wallet', [
    field('number', 'Wallet number (see Wallets)', { placeholder: '1' }),
  ]),
  'wallet-batch': () => modal('wallet-batch', 'Batch pay', [
    field('token', 'Token: BNB, USDT, USDC, WBNB, or 0x contract', { placeholder: 'USDT' }),
    field('total', 'Total amount', { placeholder: '100' }),
    field('recipients', 'Name,0xAddress,percent; ...', { style: 2, maxLength: 1000 }),
  ]),
  'wallet-swap': () => modal('wallet-swap', 'Swap BNB / USDT', [
    field('direction', 'Direction: BNB>USDT or USDT>BNB', { placeholder: 'BNB>USDT' }),
    field('amount', 'Amount', { placeholder: '0.01' }),
  ]),
  'wallet-settings': () => modal('wallet-settings', 'Whitelist + daily limit', [
    field('whitelist', 'Whitelist addresses (blank = off)', { style: 2, required: false, maxLength: 1000 }),
    field('dailyLimit', 'Daily limit per token (blank = off)', { required: false, placeholder: '50' }),
  ]),
  'wallet-backup': () => modal('wallet-backup', 'Encrypted backup', [
    field('confirm', 'Type BACKUP to show backup', { placeholder: 'BACKUP' }),
  ]),
  'wallet-restore': () => modal('wallet-restore', 'Restore backup', [
    field('backup', 'Encrypted backup JSON', { style: 2, maxLength: 2000 }),
  ]),
  price: () => modal('price', 'BNB price alert', [
    field('target', 'Target USD (blank = check now)', { required: false, placeholder: '900' }),
  ]),
  'schedule-add': () => modal('schedule-add', 'Schedule payment', [
    field('token', 'Token: BNB, USDT, USDC, WBNB, or 0x contract', { placeholder: 'USDT' }),
    field('to', 'Recipient address', { placeholder: '0x…' }),
    field('amount', 'Amount', { placeholder: '10' }),
    field('date', 'Date YYYY-MM-DD', { placeholder: '2026-12-25' }),
  ]),
  'schedule-execute': () => modal('schedule-execute', 'Execute scheduled payment', [
    field('number', 'Schedule number', { placeholder: '1' }),
  ]),
  'wallet-import': () => modal('wallet-import', 'Import wallet', [
    field('name', 'Wallet name', { required: false, placeholder: 'Imported' }),
    field('key', 'Private key', { style: 2, maxLength: 100 }),
  ]),
  'wallet-add-token': () => modal('wallet-add-token', 'Add custom token', [
    field('contract', 'BEP20 contract address', { placeholder: '0x…' }),
  ]),
  'wallet-send': () => modal('wallet-send', 'Send token', [
    field('token', 'Token: BNB, USDT, USDC, WBNB, or 0x contract', { placeholder: 'USDT' }),
    field('to', 'Recipient address', { placeholder: '0x…' }),
    field('amount', 'Amount', { placeholder: '0.01' }),
  ]),
  'wallet-export': () => modal('wallet-export', 'Export private key', [
    field('confirm', 'Type EXPORT to show your key', { placeholder: 'EXPORT' }),
  ]),
  'wallet-delete': () => modal('wallet-delete', 'Delete wallet from bot', [
    field('confirm', 'Type DELETE to remove this wallet', { placeholder: 'DELETE' }),
  ]),
  'alerts-set': () => modal('alerts-set', 'Set order alerts', [
    field('webhook', 'Discord webhook URL (secret)', { style: 2, maxLength: 500 }),
    field('wallet', 'Wallet address these alerts belong to', { placeholder: '0x…' }),
  ]),
};

// --- Routing ------------------------------------------------------------
// custom_id -> what index.js should do. Unknown ids fall back to the
// main menu instead of erroring, so old messages never dead-end.
export function routeButton(customId) {
  const id = String(customId || '').replace(/^veilpay:/, '');
  if (id === 'menu') return { action: 'show', section: 'menu' };
  if (SECTIONS[id]) return { action: 'show', section: id };
  if (id === 'privacy') return { action: 'run', command: id };
  if (id.startsWith('modal:') && MODALS[id.slice(6)])
    return { action: 'modal', modal: id.slice(6) };
  if (id.startsWith('run:')) return { action: 'run', command: id.slice(4) };
  return { action: 'show', section: 'menu' };
}

export function routeModal(customId) {
  const id = String(customId || '').replace(/^veilpay:modal:/, '');
  return MODALS[id] ? id : null;
}

// Which section a finished command returns to.
export const COMMAND_SECTION = {
  pay: 'pay', 'pay-history': 'pay', 'pay-tx': 'pay', status: 'status', track: 'status',
  'template-save': 'templates', 'template-list': 'templates',
  'template-use': 'templates', 'template-delete': 'templates',
  'alerts-set': 'alerts', 'alerts-test': 'alerts',
  'alerts-status': 'alerts', 'alerts-off': 'alerts',
  wallet: 'wallet', 'wallet-generate': 'wallet', 'wallet-import': 'wallet',
  'wallet-balance': 'wallet', 'wallet-send': 'wallet',
  'wallet-export': 'wallet', 'wallet-delete': 'wallet', 'wallet-add-token': 'wallet',
  'wallet-list': 'wallet', 'wallet-switch': 'wallet',
  'wallet-receive': 'wallet', 'wallet-history': 'wallet',
  'wallet-batch': 'wallet', 'wallet-swap': 'wallet',
  'wallet-settings': 'wallet', 'wallet-backup': 'wallet',
  'wallet-restore': 'wallet', gas: 'wallet', price: 'wallet',
  'schedule-add': 'wallet', 'schedule-list': 'wallet',
  'schedule-execute': 'wallet',
};
