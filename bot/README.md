# Veilpay Discord Bot

Use Veilpay inside Discord. Slash commands:

- /veilpay pay recipient amount agent: prepare a private payroll batch
- /veilpay privacy: show what stays private and what can be disclosed
- /veilpay status order: order status guidance

The bot never handles private keys or funds. It prepares the batch and sends
the operator to Veilpay to sign the BNB Chain deposit with their own wallet.
Replies are ephemeral so payroll details stay out of public channels.

## Run
Create a Discord application and bot, then set environment variables:

DISCORD_TOKEN=your-bot-token
DISCORD_CLIENT_ID=your-application-id

npm install discord.js
node bot/index.js

Invite the bot with the applications.commands scope.
