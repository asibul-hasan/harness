# Claude Code Client Adapter

This adapter connects the Personal AI Engineering Workbench to **Claude Code**.

---

## 1. Instruction Mapping: CLAUDE.md -> AGENTS.md

Claude Code natively searches for `CLAUDE.md` in the current working directory.
To maintain a single source of truth without duplicating instructions:

```bash
# In your target project root:
ln -sf AGENTS.md CLAUDE.md
```

This guarantees Claude Code follows the exact same 8-point identity verification and boundary rules defined in `AGENTS.md`.

---

## 2. Scoped MCP Configuration (.mcp.json)

In Claude Code, local project MCP configurations are placed in `.mcp.json`:

```json
{
  "mcpServers": {
    "agent-workspace": {
      "command": "node",
      "args": [
        "/home/asibul/app/features/mcp/personal-ai-engineering-workbench/mcp/dist/index.js"
      ],
      "env": {
        "WORKBENCH_ACTIVE_PROJECT_DIR": "."
      }
    }
  }
}
```

---

## 3. Directory Scope
Always launch Claude Code from the project root:
```bash
cd ~/Development/Office/pride-erp-backend
claude
```
Never run Claude Code in `~` or `~/Development`.
