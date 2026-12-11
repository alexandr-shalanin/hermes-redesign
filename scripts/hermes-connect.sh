#!/usr/bin/env bash
# Start the Hermes webapp backend on the home server and open a local tunnel.
#
#   ./scripts/hermes-connect.sh
#
# The remote backend stays bound to 127.0.0.1, so the dashboard is not exposed
# on the LAN. The Vite dev proxy reaches it through 127.0.0.1:9120.
set -euo pipefail

HOST="${HERMES_SSH_HOST:-hermes-server}"
PORT="${HERMES_REMOTE_PORT:-9120}"
LOCAL_PORT="${HERMES_LOCAL_PORT:-$PORT}"
SSH_OPTS=(-o BatchMode=yes -o ConnectTimeout=8)

if ! ssh "${SSH_OPTS[@]}" "$HOST" true 2>/dev/null; then
  echo "Cannot reach $HOST over SSH. Check ~/.ssh/config." >&2
  exit 1
fi

ssh "${SSH_OPTS[@]}" "$HOST" "
  export PATH=\$HOME/.local/bin:\$PATH
  if ! ss -ltn 2>/dev/null | grep -q ':${PORT} '; then
    nohup hermes serve --skip-build --port ${PORT} > \$HOME/.hermes/serve-${PORT}.log 2>&1 &
    sleep 1
  fi
"

if ! lsof -nP -iTCP:"$LOCAL_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  nohup ssh -N "${SSH_OPTS[@]}" \
    -o ExitOnForwardFailure=yes \
    -o ServerAliveInterval=30 \
    -L "${LOCAL_PORT}:127.0.0.1:${PORT}" \
    "$HOST" > /tmp/hermes-tunnel.log 2>&1 &
fi

for _ in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS -m 3 "http://127.0.0.1:${LOCAL_PORT}/api/status" >/dev/null 2>&1; then
    echo "Hermes on ${HOST} is reachable at http://127.0.0.1:${LOCAL_PORT}"
    exit 0
  fi
  sleep 1
done

echo "The tunnel opened but Hermes did not answer. See ~/.hermes/serve-${PORT}.log on ${HOST}." >&2
exit 1
