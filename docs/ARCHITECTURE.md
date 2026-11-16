# Architecture Specification: Personal AI Engineering Workbench

## 1. System Vision
The Personal AI Engineering Workbench creates a portable, host-level isolation harness for autonomous and interactive AI coding agents. It ensures that an agent working across disparate domains (e.g. corporate enterprise ERP vs. personal consumer apps) maintains separate contexts, separate credentials, separate memory stores, and separate infrastructure permissions.

---

## 2. Multi-Layered Architecture

```
Layer 1: Host OS & Filesystem
  ├── Physical path segregation (~/Development/Office vs ~/Development/Personal)
  ├── Multi-key SSH configuration (~/.ssh/config)
  └── Conditional Git includes (~/.gitconfig includeIf)

Layer 2: Workbench Core (This Git Repository)
  ├── Global Agent Rules (core/GLOBAL_RULES.md)
  ├── Security & Memory Policies (core/SECURITY_POLICY.md, MEMORY_POLICY.md)
  ├── Environment Profiles (profiles/office, profiles/personal)
  └── Automation & Verification Scripts (scripts/)

Layer 3: Project Mind (.agent/ inside each repo)
  ├── Project Identity Manifest (.agent/project.yaml)
  ├── Domain & Architecture Context (.agent/CONTEXT.md)
  ├── Architectural Decision Records (.agent/DECISIONS.md)
  ├── Local Operational Runbook (.agent/SERVER_RUNBOOK.md)
  └── Private Project Memory (.agent/memory/)

Layer 4: MCP Service Boundary
  ├── Filesystem MCP: Jailed to active project repository root
  ├── Memory MCP: Scoped strictly to active project_id
  ├── GitHub MCP: Scoped to active profile organization & account
  └── Server MCP: Tiered access (Dev/Test/Staging/Production Read-Only)

Layer 5: Client Execution Layer
  ├── Antigravity (First-class native integration)
  ├── Claude Code (CLAUDE.md symlink adapter)
  ├── Cursor (.cursorrules adapter)
  └── Codex (Layered AGENTS.md)
```

---

## 3. Data Flow & Boundary Enforcement

### Development Turn Lifecycle
1. **Launch:** Developer opens agent client directly inside the leaf project repository (e.g., `cd ~/Development/Office/pride-erp-frontend`).
2. **Identification:** Agent reads `AGENTS.md` and `.agent/project.yaml`.
3. **Verification:** Agent confirms:
   - CWD matches repository root.
   - `git config user.email` resolves to expected profile email via `includeIf`.
   - Git remote origin matches profile SSH host alias.
4. **Context Ingestion:** Agent loads `.agent/CONTEXT.md`, local ADRs, and active project memory. It explicitly *cannot* read sibling or parent project files.
5. **Execution:** Agent makes changes, runs local test suite (`commands.test`).
6. **Commit:** Commits made with isolated identity.
7. **Memory Proposal:** Any new architectural insight or bug pattern discovered triggers a proposed memory update, awaiting human approval before being persisted.
