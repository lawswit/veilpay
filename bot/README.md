# Veilpay Discord Bot

Use Veilpay inside Discord: prepare private payroll batches, save batch
templates, track order status, and get webhook alerts when an order
completes. The bot never handles private keys or funds. Signing always
happens in the operator's wallet in the Veilpay web app. Every reply is
ephemeral, so payroll details stay out of public channels.

## Navigation

Run `/veilpay menu` for a Telegram-style button menu: an embed with
**Pay / Status / Templates / Alerts** and **Privacy / Wallet / Help**
buttons. Taps update the same private (ephemeral) message in place,
inputs open modals instead of chat text, and every screen has a
**⬅ Back to menu** button. Nothing is posted publicly.

## Commands

All commands live under `/veilpay`:

| Command | What it does |
|---|---|
| `menu` | Open the button menu (recommended) |
| `help` | How to use the bot |
| `pay recipient amount agent` | Prepare and validate a one-recipient private payroll batch |
| `track order tx token amount` | Track an order from the web app so status and alerts work |
| `status order` | Order status by order ID, or deposit status by tx hash (checked on BNB Chain) |
| `template-save name recipients` | Save a batch template: `Name,0xAddress,percent; Name,0xAddress,percent` |
| `template-list` | List your templates |
| `template-show name` | Show a template with CSV export |
| `template-use name cap token` | Simulate a template at a budget cap |
| `template-delete name` | Delete a template |
| `alerts-set webhook wallet` | Save your Discord webhook, bound to your wallet; sends a connected test message |
| `alerts-test` | Send a test alert |
| `alerts-status` | Show your alert configuration (webhook masked) |
| `alerts-off` | Delete your webhook from the bot store |
| `privacy` | What stays private, what can be disclosed |
| `wallet` | Safe wallet linking options |

Templates, tracked orders, and alert webhooks are stored per Discord
user on the bot host. One user never sees another user's data. A
webhook URL is a secret: it is never echoed in replies or logs.

Order status boundary: Hinkal private-withdrawal status needs the
operator's wallet session signature, which the bot never holds. The bot
checks the deposit transaction on BNB Chain and tracks the order;
Hinkal-side status is shown in the web app after wallet authorization.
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

- Never paste a private key or seed phrase in Discord. The bot has no
  key import or export command on purpose.
- The bot never custodies funds. Every deposit is signed in the
  operator wallet in the web app.
- Bot token and webhook URLs are secrets: environment or secret
  manager only, never chat, never git.
- If a webhook URL leaks, delete it in Discord channel settings and
  run `alerts-set` again with a fresh one.
