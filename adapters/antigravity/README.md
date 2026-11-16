# Antigravity Client Adapter

This adapter connects the Personal AI Engineering Workbench to **Antigravity**.

---

## How Antigravity Integrates with the Workbench

Antigravity operates with deep support for:
1. **Layered Rules:** Antigravity reads repository rules and global system instructions.
2. **Workspaces & Skills:** Workspaces opened in Antigravity can declare local rules and invoke specialized skills.
3. **Interactive Sidecars & Artifacts:** Generates rich markdown artifacts for architectural reviews and memory proposals.

---

## 1. Project Onboarding in Antigravity

When opening any project in Antigravity:
1. Open the project root directly:
   ```bash
   # e.g. For an office project
   cd ~/Development/Office/pride-erp-frontend
   ```
2. Antigravity will discover the root `AGENTS.md` and `.agent/project.yaml`.
3. The agent will execute the 8-point identity verification before any modification.

---

## 2. Antigravity Global Rule Symlink (Optional)
To ensure Antigravity always applies `core/GLOBAL_RULES.md` as a global user rule across all sessions:

```bash
mkdir -p ~/.gemini/config/rules/
ln -sf "$(pwd)/../../core/GLOBAL_RULES.md" ~/.gemini/config/rules/WORKBENCH_GLOBAL_RULES.md
```

---

## 3. Custom MCP Integration in Antigravity
When the Phase 3 Agent Workspace MCP server is built, it can be registered in Antigravity's MCP configuration (`~/.gemini/antigravity/mcp/` or project `.antigravity/mcp.json`) to enforce active project discovery and memory scoping dynamically.
