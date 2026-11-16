# Agent Workspace MCP Server

The **Agent Workspace MCP Server** enforces project containment, active Git identity verification, and scoped memory boundaries at the tool protocol layer.

---

## Why a Custom MCP Server?

General MCP servers (like standard filesystem or terminal servers) inherit raw OS permissions and grant broad access across directories.

The **Agent Workspace MCP** locks the agent session to the active project repository:
1. **Repository-Anchored Resolution:** Resolves the active project from Git root and `.agent/project.yaml`.
2. **Project Scoped Memory:** Queries and updates are strictly sandboxed to `.agent/memory/`. An agent cannot query another project's memory.
3. **Identity Verification:** Inspects `git config user.email` and remote origin on demand to catch misconfigurations before commits or pushes.
4. **Server Approval Gate:** Production server mutations require human approval tokens.

---

## Tools Exposed

| Tool Name | Purpose |
|---|---|
| `get_active_project` | Returns current project identity, profile, and verification state |
| `get_project_context` | Loads `.agent/CONTEXT.md` and tech stack metadata |
| `search_project_memory` | Searches `.agent/memory/` for facts and rules |
| `save_project_memory` | Saves human-approved knowledge entries |
| `get_project_rules` | Loads project `AGENTS.md` and `.agent/DECISIONS.md` |
| `get_git_identity` | Compares active `user.email` against manifest expected email |
| `verify_github_remote` | Confirms remote origin matches profile boundaries |
| `get_project_servers` | Lists authorized servers mapped in `project.yaml` |
| `get_server_status` | Inspects server health and operational policy |
| `execute_approved_action`| Executes an action with human confirmation gates |

---

## Build & Run

```bash
# Compile TypeScript
npm run build

# Start via stdio (for MCP clients)
node dist/index.js
```
