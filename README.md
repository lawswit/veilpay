# Veilpay

Private agent treasury on BNB Chain, powered by Hinkal private transactions.

Companies are starting to pay AI agents and micro-contractors onchain. Public
payments expose cost structure, vendor relationships, and compensation to every
competitor. Veilpay pays a whole batch in one private order: funds enter the
Hinkal privacy pool and recipients are paid without a visible sender link.
Auditors receive selective proof instead of full treasury access.

## Flow
1. Connect wallet on BNB Chain mainnet.
2. Build a payroll batch with live validation and a budget cap.
3. Authorize a Hinkal session with a wallet signature.
4. Prepare a Hinkal Private Send order for all recipients.
5. Sign and broadcast the deposit; private withdrawals are scheduled by Hinkal.
6. Poll order status and export selective disclosure proof.

## Privacy boundary
Private: sender to recipient link, individual compensation, treasury structure,
vendor relationships. Selective: payment proof, batch total, recipient receipt.
Public: deposit into the privacy pool and withdrawal scheduling.

## Run
Open index.html through any static server. Tests: npm test.

## Status
Batch builder, validation, budget guard, privacy report, wallet connect, and
Hinkal Private Send integration code are complete. The mainnet deposit step
requires the operator wallet signature and funds.

## Features
- Percentage allocation: enter a budget cap and percentages, amounts auto-adjust and normalize.
- Token selector for USDT, USDC, and WBNB on BNB Chain.
- Discord bot with ephemeral slash commands: pay, order status and tracking,
  batch templates, per-user webhook alerts, privacy, wallet. See bot/README.md.
- The bot never handles private keys or funds; signing stays in the operator wallet.
- End-to-end prepare flow with amount confirmation and Hinkal session authorization.
