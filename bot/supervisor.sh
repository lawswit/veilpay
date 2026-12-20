#!/bin/bash
# Veilpay bot 24/7 supervisor (run under systemd veilpay-bot.service).
# Keeps interactions.js + Pinggy tunnel alive, re-sets Discord endpoint
# on every tunnel reconnect. No token read/printed/stored.
set -u
BOT_DIR="$(cd "$(dirname "$0")" && pwd)"
DISCORD_PY="${HOME:-/home/hatch}/workspace/custom-connectors/custom.discord-bot/bin/discord.py"
LOG=/tmp/veilpay-pinggy.log
NODE_PID=""; SSH_PID=""
cleanup(){ kill $NODE_PID $SSH_PID 2>/dev/null; exit 0; }
trap cleanup TERM INT

start_node(){
  # Node fetch ignores *_proxy env unless this is set; without it every
  # outbound call (RPC/Hinkal/Discord followup) fails and deferred
  # interactions stay stuck on "thinking...".
  (cd "$BOT_DIR" && NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS="${NODE_EXTRA_CA_CERTS:-/run/hatch/egress-tls/ca-bundle.pem}" exec node interactions.js) >> /tmp/veilpay-interactions.log 2>&1 &
  NODE_PID=$!
  echo "[supervisor] node pid $NODE_PID"
}
ensure_node(){
  if ! curl -s -m 3 http://127.0.0.1:8787/health >/dev/null 2>&1; then
    echo "[supervisor] health fail, restarting node"
    kill $NODE_PID 2>/dev/null; sleep 1; start_node; sleep 2
  fi
}
start_node; sleep 2; ensure_node

while true; do
  ensure_node
  : > "$LOG"
  ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
    -o ServerAliveInterval=20 -o ServerAliveCountMax=3 \
    -o "ProxyCommand=python3 $BOT_DIR/proxy-connect.py %h %p" \
    -p 443 -R0:localhost:8787 a.pinggy.io >> "$LOG" 2>&1 &
  SSH_PID=$!
  URL=""
  for _ in $(seq 1 30); do
    URL=$(grep -oE 'https://[a-z0-9-]+\.free\.pinggy\.net' "$LOG" | head -1)
    [ -n "$URL" ] && break; sleep 2
  done
  if [ -n "$URL" ]; then
    echo "[supervisor] tunnel $URL"
    curl -s -m 10 "$URL/health"; echo
    python3 "$DISCORD_PY" set-endpoint "$URL/" || echo "[supervisor] set-endpoint failed, will retry on reconnect"
    echo "$URL" > /tmp/veilpay-tunnel-url.txt
  else
    echo "[supervisor] tunnel failed"; tail -3 "$LOG"
  fi
  # Watchdog while tunnel lives: node health every 15s
  while kill -0 $SSH_PID 2>/dev/null; do ensure_node; sleep 15; done
  echo "[supervisor] tunnel closed, reconnecting in 5s"; sleep 5
done
