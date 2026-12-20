# Veilpay

![Veilpay](evidence/readme/hero.svg)

**Pay agents. Reveal nothing.**

Private agent treasury on BNB Chain, powered by Hinkal private transactions.
Built for the **BNB Chain Privacy Hackathon** (Hinkal track).

- 🌐 Live demo: https://lawswit.github.io/veilpay/
- 💻 Code: https://github.com/lawswit/veilpay
- 🤖 Discord bot: [invite](https://discord.com/oauth2/authorize?client_id=1584260083167006803&scope=bot%20applications.commands&permissions=0) — run `/veilpay menu`
- 🎬 Pitch video: `evidence/video/veilpay-pitch-v3-voice.mp4`

## Problem

Companies are starting to pay AI agents and micro-contractors onchain. Public
payments expose cost structure, vendor relationships, and compensation to every
competitor watching the chain. A normal multisig payroll is a public org chart
with salaries attached.

## Solution

Veilpay pays a whole batch in **one private order** through Hinkal private
routing: funds enter the Hinkal privacy pool and recipients are paid without a
visible sender link. Auditors still get selective proof instead of full
treasury access.

One product, two surfaces:

| Surface | For |
|---|---|
| **Web app** | Treasury operators: batch builder, approvals, receipts, disclosure |
| **Discord bot** | Teams already in Discord: private pay, wallet, templates, alerts — all ephemeral, button-driven |

## Web app

![Veilpay web app](evidence/readme/web.svg)

![Batch tools](evidence/readme/tools.svg)

### Features

- **Batch payroll** — percentage or CSV batch (`name,address,percent`),
  downloadable CSV template, live validation, budget cap (max 100), minimum
  $0.01 with BNB/WBNB auto-converted to USD.
- **Tokens** — USDT, USDC, WBNB, BNB on BNB Chain mainnet (chainId 56).
- **Wallet connect** — injected wallet or WalletConnect QR (BNB Chain only),
  ownership-proof signature, live holdings.
- **One-click Prepare** — Hinkal session authorization, exact approve
  (batch + Hinkal fee, decoded from deposit calldata), deposit simulation
  before broadcast, tx hash shown for every action, live order-status polling.
- **Privacy simulation** — dry-run total, allowance, per-recipient amounts,
  warnings, and what stays private before you send.
- **Private receipts** — per-recipient receipt ID that does not leak other
  recipients or the treasury total.
- **Approval quorum** — require N unique wallet `personal_sign` approvals
  before Prepare.
- **Treasury tools** — address book, named batch templates, recurring
  schedule reminders (weekly/monthly, wallet confirms each send), merchant
  checkout link + QR, tax proof with hidden addresses, AES-GCM encrypted
  batch export/import, order history with per-token stats.
- **Discord alerts** — per-wallet webhook, order submitted/completed alerts:
  `Veilpay webhook connected. on 0x38a...975d wallet Order alerts will appear here.`

![What stays private](evidence/readme/privacy.svg)

![How the flow works](evidence/readme/flow.svg)

### Flow

1. Connect wallet on BNB Chain mainnet.
2. Build a payroll batch with live validation and a budget cap.
3. Authorize a Hinkal session with a wallet signature.
4. Prepare a Hinkal Private Send order for all recipients.
5. Approve exact amount, simulate, sign and broadcast the deposit.
6. Poll order status; export selective disclosure proof for auditors.

## Discord bot

![Veilpay bot menu](evidence/readme/bot-menu.svg)

![Veilpay bot wallet](evidence/readme/bot-wallet.svg)

Full guide: [bot/README.md](bot/README.md)

- **Button navigation, state-aware** — `/veilpay menu` opens an ephemeral
  menu. No wallet yet: only **Generate / Import / Help**. With a wallet:
  **Balance / Receive / Send / Export / Delete**. Simple on purpose; advanced
  tools stay on slash commands.
- **Private payment, automatic** — Pay → New payment sends through Hinkal
  directly from the bot wallet: session sign → prepare order → exact approve
  (batch + fee) → simulate → broadcast deposit → poll. No app signing step,
  no manual tx-hash entry; order ID + deposit tx hash (clickable BscScan
  link) are recorded in History automatically. Multi-recipient in one order:
  `Name,0x,amount; Name,0x,amount`, or send a saved template at a budget cap.
- **Tokens** — BNB, USDT, USDC, WBNB, plus **any custom BEP20 contract**:
  paste the address and the bot fetches name, symbol, decimals, and balance
  on-chain first, then it works in Balance, Send, and Pay.
- **Wallet** — generate/import/export/delete, balance with icons
  (🟡 BNB, 💵 USDT, 🔵 USDC, 🟠 WBNB, total USD), receive QR, send, history.
  No password column; keys stored only as AES-256-GCM ciphertext under a
  server secret. Hot wallet: small funds only.
- **Templates & alerts** — batch templates, order tracking/status, per-user
  webhook alerts on completion. Every reply is ephemeral; one user never
  sees another user's data. No referral links.
- **Never stuck** — slow actions ack instantly and edit the message when
  done; double-clicks are locked so a payment cannot send twice.
- **24/7** — HTTP interactions endpoint (Ed25519-verified, no bot token
  read) under a systemd supervisor with auto-restart and health watch.

## Privacy model

| Private | Selective | Public |
|---|---|---|
| Sender → recipient link | Payment proof for auditors | Deposit into the privacy pool |
| Individual compensation | Batch total | Withdrawal scheduling |
| Treasury structure, vendor list | Per-recipient receipt | Token + total amount in |

## Why BNB Chain + Hinkal

- BNB Chain is where the agents, contractors, and stablecoin liquidity
  already are; fees are low enough for micro-payments.
- Hinkal provides the privacy pool, Private Send API, and relayer-run
  private withdrawals. Veilpay has **no smart contract of its own** —
  deposit goes directly to Hinkal's contract, matching the track's
  SDK/API/Wallet-as-a-Service expectation.

## Evidence

- Mainnet orders submitted from the web app (USDT 0.01):
  - order `7692f00c-74f6-4592-b149-bd72399c6e15`, tx
    [`0x95e34d…8c1b`](https://bscscan.com/tx/0x95e34d86134fe29ee513db09eeda9b708a1ed740989d03b7dea52d4fa8b28c1b)
  - order `d225a0ba-e9e5-4465-844f-745c5644ade0`, tx
    [`0x4e3000…7e03`](https://bscscan.com/tx/0x4e3000ee958072814c3646cd19586226f6bdb356da1672b7ce0c56ccf0c7e03)
- Tests: `npm test` — **53 pass, 0 fail** (payroll, bot menu/wallet/tokens,
  Hinkal auto-send mock, deferred-ack + double-click lock).
- Gallery: `evidence/gallery/` · Bot screenshots: `evidence/bot/` ·
  Pitch video with voiceover: `evidence/video/veilpay-pitch-v3-voice.mp4`

Honest limits: live Hinkal send from the bot is mock-tested; try a small
amount first. Bot tunnel reconnects automatically; a permanent HTTPS host
removes the brief reconnect gap.

## Run

```bash
# Web app: any static server
npx serve .

# Tests
npm test

# Discord bot (see bot/README.md)
cd bot && npm install && npm run start:auto
```

## Tech stack

Vanilla JS web app (no framework) · Hinkal Private Send API · WalletConnect
Ethereum Provider (chain 56 only) · Discord interactions (Ed25519) ·
Node 20 · GitHub Pages

## Roadmap

- Permanent HTTPS host for the bot endpoint
- Scheduled private payroll with operator confirmation
- Auditor disclosure portal with expiring proof links
- Multi-treasury roles and spending policies

---

*Bootstrapped; not currently fundraising.*
