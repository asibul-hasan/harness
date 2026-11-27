#!/usr/bin/env bash
# ==============================================================================
# start-harness.sh
# Cross-platform launcher for Aidly AI Harness (Ubuntu 26 LTS / Linux / macOS / Git Bash)
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="${WORKBENCH_HOME:-$(cd "${SCRIPT_DIR}/.." && pwd)}"

cd "${REPO_ROOT}"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (>=20.19) is required." >&2
  exit 1
fi

NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
if [ "${NODE_MAJOR}" -lt 20 ]; then
  echo "Error: Node.js 20+ is required (found $(node -v)). Recommended: Node 24 LTS." >&2
  exit 1
fi

if [ ! -d "${REPO_ROOT}/node_modules" ]; then
  echo "-> Installing npm workspace dependencies..."
  npm install
fi

MODE="${1:-dev}"
if [ "${MODE}" = "prod" ] || [ "${MODE}" = "start" ]; then
  echo "-> Building Aidly AI (MCP + Daemon + Web)..."
  npm run build
  echo "-> Starting Aidly AI Daemon + Web on http://${AIDLY_HOST:-127.0.0.1}:${AIDLY_PORT:-4310}"
  exec npm --workspace=@aidly-ai/daemon run start
else
  echo "-> Starting Aidly AI Dev Server (Daemon :4310 + Web :5173)..."
  exec npm run dev
fi
