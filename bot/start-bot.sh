#!/bin/bash
# Start Veilpay bot supervisor. MUST be launched from an exec session
# (agent/cron), NOT systemd: the VM egress proxy credential is bound
# to the launching exec session and rotates per exec, so a systemd
# bot receives interactions but every outbound fetch is cancelled
# and deferred replies stick on "thinking...".
# Health check: curl http://127.0.0.1:8787/health/full
# If ok:false or unreachable, kill old supervisor/node and rerun this.
set -u
BOT_DIR="$(cd "$(dirname "$0")" && pwd)"
if curl -s -m 12 http://127.0.0.1:8787/health/full | grep -q '"ok":true'; then
  echo "veilpay bot already healthy (outbound ok)"
  exit 0
fi
pkill -f 'bash supervisor.sh' 2>/dev/null
pkill -f 'node interactions.js' 2>/dev/null
sleep 2
cd "$BOT_DIR"
NODE_USE_ENV_PROXY=1 nohup bash supervisor.sh >> /tmp/veilpay-supervisor.log 2>&1 &
echo "veilpay supervisor started pid $!"
for _ in $(seq 1 20); do
  sleep 2
  if curl -s -m 12 http://127.0.0.1:8787/health/full | grep -q '"ok":true'; then
    echo "veilpay bot healthy (outbound ok), tunnel: $(cat /tmp/veilpay-tunnel-url.txt 2>/dev/null)"
    exit 0
  fi
done
echo "veilpay bot NOT healthy yet, see /tmp/veilpay-supervisor.log"
exit 1
