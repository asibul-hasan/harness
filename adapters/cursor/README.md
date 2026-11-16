# Cursor Client Adapter

This adapter connects the Personal AI Engineering Workbench to **Cursor**.

---

## 1. Instruction Mapping: .cursorrules -> AGENTS.md

Cursor reads rules from `.cursorrules` or `.cursor/rules/*.mdc`.
To link Cursor to the Workbench project rules:

```bash
# In your target project root:
ln -sf AGENTS.md .cursorrules
```

---

## 2. Cursor MCP Configuration

Configure project-scoped MCP in `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "agent-workspace": {
      "command": "node",
      "args": [
        "/home/asibul/app/features/mcp/personal-ai-engineering-workbench/mcp/dist/index.js"
      ]
    }
  }
}
```
