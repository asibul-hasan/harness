#!/usr/bin/env bash
# ==============================================================================
# start-desktop.sh
# Launch Aidly AI Desktop App on Ubuntu 26.04 LTS, Linux, macOS, or Git Bash
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="${WORKBENCH_HOME:-$(cd "${SCRIPT_DIR}/.." && pwd)}"
cd "${REPO_ROOT}"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (>=20.19) is required." >&2
  exit 1
fi

if [ ! -d "${REPO_ROOT}/node_modules" ]; then
  echo "-> Installing npm workspace dependencies..."
  npm install
fi

MODE="${1:-prod}"
EXTRA_ARGS=()

# Ubuntu 24.04 / 26.04 LTS restricts unprivileged user namespaces via AppArmor.
# Pass --no-sandbox automatically for unpacked local Electron launches when restricted.
if [ "$(uname -s)" = "Linux" ] && [ -r /proc/sys/kernel/apparmor_restrict_unprivileged_userns ]; then
  if [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns)" = "1" ]; then
    EXTRA_ARGS+=("--no-sandbox")
  fi
fi

if [ "${MODE}" = "dev" ]; then
  echo "-> Building MCP, Daemon & Desktop and starting Aidly AI Desktop (HMR dev mode)..."
  npm run build:mcp
  npm run build:daemon
  npm --workspace=@aidly-ai/desktop run build
  export AIDLY_DEV_WEB_URL="http://127.0.0.1:5173"
  exec npx concurrently -k -n WEB,DESKTOP -c cyan,green \
    "npm --workspace=@aidly-ai/web run dev" \
    "node -e \"(async()=>{for(let i=0;i<60;i++){try{await fetch('http://127.0.0.1:5173');process.exit(0)}catch{}await new Promise(r=>setTimeout(r,250))}process.exit(1)})()\" && npx electron apps/desktop ${EXTRA_ARGS[*]:-}"
else
  echo "-> Building Aidly AI Desktop..."
  npm run build
  npm --workspace=@aidly-ai/desktop run build
  exec npx electron apps/desktop "${EXTRA_ARGS[@]}"
fi
