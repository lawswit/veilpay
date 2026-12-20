# Veilpay Discord Bot

Use Veilpay inside Discord: send private payments automatically from your bot wallet (Hinkal session, approve, deposit, history all handled in Discord; no app signing step), save batch
templates, track order status, and get webhook alerts when an order
completes. Wallet tools are built in: generate/import/export, balance, send,
batch pay, swap, QR receive, history, gas, whitelist + daily limit,
encrypted backup/restore, price alert, scheduled pay, multi-wallet.
Keys are stored only as AES-256-GCM ciphertext under a server secret
(`VEILPAY_BOT_SECRET` or `bot/.bot-secret`, chmod 600). No password column:
Generate/Import need no password; Export/Delete/Backup ask you to type
EXPORT/DELETE/BACKUP. Legacy password wallets migrate after unlock.
Add token: paste any BEP20 contract; bot fetches name, symbol, decimals, and balance first, then it appears in Balance and works in Send/Pay.

Hot wallet: keep small funds here. No referral links anywhere. Every reply is
ephemeral, so payroll details stay out of public channels.

## Navigation

Run `/veilpay menu`. Buttons are simple and state-aware: main menu is
**Wallet / Pay / Status / Help**. No wallet yet shows only
**Generate / Import / Help**; with a wallet it shows
**Balance / Receive / Send / Export / Delete**. Advanced tools
(batch, swap, history, settings, backup, schedule) stay on slash
commands, not buttons. Slow actions ack instantly and edit the
message when done, so Discord never shows "didn't respond in time".

## Commands

All commands live under `/veilpay`:

| Command | What it does |
|---|---|
| `menu` | Open the button menu (recommended) |
| `help` | How to use the bot |
| `pay token recipient amount agent` | Send privately + automatically from bot wallet; token BNB, USDT, USDC, WBNB, or Custom contract. Modal also accepts multi-recipient `Name,0x,amount; ...` |
| `pay-history` | Payment history; tx hashes link to BscScan |
| `pay-tx number tx` | Legacy: attach tx hash to an old prepared payment (new payments record tx hash automatically) |
| `track order tx token amount` | Track an order from the web app so status and alerts work |
| `status order` | Order status by order ID, or deposit status by tx hash (checked on BNB Chain) |
| `template-save name recipients` | Save a batch template: `Name,0xAddress,percent; Name,0xAddress,percent` |
| `template-list` | List your templates |
| `template-show name` | Show a template with CSV export |
| `template-use name cap token` | Send template batch privately + automatically at a budget cap |
| `template-delete name` | Delete a template |
| `alerts-set webhook wallet` | Save your Discord webhook, bound to your wallet; sends a connected test message |
| `alerts-test` | Send a test alert |
| `alerts-status` | Show your alert configuration (webhook masked) |
| `alerts-off` | Delete your webhook from the bot store |
| `privacy` | What stays private, what can be disclosed |
| `wallet` | Simple wallet buttons, state-aware (advanced tools are slash-only) |
| `wallet-balance` `wallet-list` `wallet-receive` `wallet-history` | Balance, wallets, QR, history |
| `gas` `price` `schedule-list` | Gas tracker, price alert, schedules |

Templates, tracked orders, and alert webhooks are stored per Discord
user on the bot host. One user never sees another user's data. A
webhook URL is a secret: it is never echoed in replies or logs.

Private pay flow: bot wallet signs the Hinkal session locally, prepares
the order, approves the exact deposit amount (batch + fee), simulates,
broadcasts the deposit, polls the order, and records order ID + deposit
tx hash (BscScan link) in History automatically. Multi-recipient in one
order via the Pay modal or a template.
When a tracked order completes or fails, one alert is sent to your
webhook:

```text
Veilpay webhook connected. on 0x38a...975d wallet Order alerts will appear here.
Veilpay order completed: <order-id>
```

## Run it

1. Create an application and bot in the Discord Developer Portal
   (Applications, New Application, Bot, Reset Token). No privileged
   gateway intents are needed; the bot uses slash commands only.
2. Put the token in a secret store, never in chat and never in git:
   - Host secret manager (recommended), or
   - Local file: copy `.env.example` to `.env`, fill it in on the bot
     host, then `chmod 600 .env`.
3. Install and start (Node 20+):

   ```bash
   cd bot
   npm install
   DISCORD_TOKEN=... DISCORD_CLIENT_ID=... npm start
   ```

   With a `.env` file, load it first, for example
   `set -a; . ./.env; set +a; npm start`.
4. Invite the bot with the `applications.commands` and `bot` scopes.
   It needs no channel permissions beyond responding to interactions.
5. Optional: set `DISCORD_GUILD_ID` while testing so slash commands
   register in one server instantly instead of globally.
6. Optional: set `VEILPAY_BOT_DATA` to choose where per-user
   templates, orders, and alert webhooks are stored
   (default `bot/data.json`, written with mode 600, gitignored).

## Test without Discord

Handlers are tested locally with an in-memory store and a mock fetch,
no token and no network:

```bash
cd ..
npm test
```

## Security rules

- Import/export only through the private modal, never in chat text.
  Key is encrypted at rest (AES-256-GCM + server secret), never logged.
- Hot wallet risk: anyone with your Discord account can
  send. Keep small funds, use whitelist + daily limit, back up offline.
- Keep `bot/.bot-secret` backed up with `data.json`; without it stored keys cannot be decrypted.
- Bot token and webhook URLs are secrets: environment or secret
  manager only, never chat, never git.
- If a webhook URL leaks, delete it in Discord channel settings and
  run `alerts-set` again with a fresh one.

## Automatic mode (no bot token)

`npm run start:auto` runs the HTTP interactions endpoint
(`interactions.js`) plus a public HTTPS tunnel and sets the Discord
Interactions Endpoint URL automatically. Discord signs every
interaction with the app Ed25519 key; the endpoint verifies with the
public key and answers in the HTTP response, so no bot token is read
or stored. Discord verifies the endpoint with a signed PING on save.
Free tunnels expire after about 60 minutes; the supervisor reconnects
and re-sets the new URL. For a permanent URL, host `interactions.js`
on any HTTPS host and set that URL as the Interactions Endpoint URL.
Gateway mode (`npm start`) remains available and needs the token in
the host environment.
