#!/usr/bin/env bash
# ==============================================================================
# setup-antigravity-agent.sh
# Connects Personal AI Engineering Workbench to Antigravity as an active agent
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORKBENCH_ROOT="${WORKBENCH_HOME:-$(cd "${SCRIPT_DIR}/../.." && pwd)}"

echo "=========================================================="
echo " Personal AI Engineering Workbench: Antigravity Agent Setup"
echo "=========================================================="

GEMINI_CONFIG_DIR="${HOME}/.gemini/config"
PLUGIN_TARGET_DIR="${GEMINI_CONFIG_DIR}/plugins/personal-ai-engineering-workbench"

mkdir -p "${PLUGIN_TARGET_DIR}/rules"
mkdir -p "${PLUGIN_TARGET_DIR}/skills/workbench"

# 1. Link or Copy Global Rules into Antigravity Plugin Rules
echo "-> Installing Global Agent Operating Rules..."
cp "${WORKBENCH_ROOT}/core/GLOBAL_RULES.md" "${PLUGIN_TARGET_DIR}/rules/AGENTS.md"

# 2. Register Agent Workspace MCP in mcp_config.json
echo "-> Registering Agent Workspace MCP in ~/.gemini/config/mcp_config.json..."
MCP_CONFIG="${GEMINI_CONFIG_DIR}/mcp_config.json"
NODE_PATH=$(which node)
MCP_ENTRYPOINT="${WORKBENCH_ROOT}/mcp/dist/index.js"

python3 - << EOF
import json, os

config_path = "${MCP_CONFIG}"
if os.path.exists(config_path):
    with open(config_path, "r") as f:
        data = json.load(f)
else:
    data = {"mcpServers": {}}

data.setdefault("mcpServers", {})
data["mcpServers"]["agent-workspace-mcp"] = {
    "command": "node",
    "args": ["${MCP_ENTRYPOINT}"]
}

with open(config_path, "w") as f:
    json.dump(data, f, indent=2)
print("  ✓ Registered agent-workspace-mcp in " + config_path)
EOF

# 3. Create Plugin Manifest
cat << EOF > "${PLUGIN_TARGET_DIR}/plugin.json"
{
  "name": "personal-ai-engineering-workbench",
  "displayName": "Personal AI Engineering Workbench",
  "description": "Multi-tenant isolated project mind workbench with strict boundary enforcement, Git conditional identity, and scoped memory.",
  "version": "1.0.0"
}
EOF

# 4. Create Skill
cat << EOF > "${PLUGIN_TARGET_DIR}/skills/workbench/SKILL.md"
---
name: personal-ai-engineering-workbench
description: >-
  Manage and operate within the Personal AI Engineering Workbench. Use when the user asks
  to create, verify, or switch between Office and Personal projects, inspect project memory,
  check active Git identities, or execute approved server actions.
---

# Personal AI Engineering Workbench Skill

Use this skill to navigate, scaffold, verify, and operate isolated project environments.

## 1. Project Verification
Run: ${WORKBENCH_ROOT}/scripts/verify-project.sh
Or use the agent-workspace-mcp tool: get_active_project.

## 2. Project Scaffolding
- Office: ${WORKBENCH_ROOT}/scripts/create-project.sh --profile office --name <name>
- Personal: ${WORKBENCH_ROOT}/scripts/create-project.sh --profile personal --name <name>

## 3. Memory & Server Tools
Use agent-workspace-mcp tools:
- Index-Then-Read: list_memory_index, search_project_memory, read_memory
- Batch queue: propose_memory, list_pending_memories, promote_pending_memory
- Direct save & server: save_project_memory, get_server_status
EOF

# 5. Install SessionStart Hooks
echo "-> Installing SessionStart Lifecycle Hook..."
mkdir -p "${PLUGIN_TARGET_DIR}/hooks"
cp "${WORKBENCH_ROOT}/adapters/antigravity/hooks.json" "${PLUGIN_TARGET_DIR}/hooks.json"
cp "${WORKBENCH_ROOT}/adapters/antigravity/hooks/session-start.py" "${PLUGIN_TARGET_DIR}/hooks/session-start.py"
chmod +x "${PLUGIN_TARGET_DIR}/hooks/session-start.py"

echo ""
echo "✓ Antigravity agent integration completed successfully!"
echo "=========================================================="
