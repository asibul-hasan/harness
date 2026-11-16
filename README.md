# Personal AI Engineering Workbench

> **One agent infrastructure, multiple isolated project minds, zero automatic knowledge leakage between projects.**

The Personal AI Engineering Workbench is a portable, modular engineering foundation for developers working across corporate (Office) and personal codebases with AI coding agents (Antigravity, Claude Code, Cursor, Codex).

It solves the fundamental problem of agent context contamination: **MCP provides access to tools and data, but it does not guarantee memory or credential isolation.** That boundary is enforced at the operating system, Git configuration, and agent instruction levels.

---

## Architecture Overview

```
                        PERSONAL AI ENGINEERING WORKBENCH
                        (Portable Core in Git Repository)
                                        │
           ┌────────────────────────────┴────────────────────────────┐
           ▼                                                         ▼
   OFFICE PROJECT MIND                                     PERSONAL PROJECT MIND
   - Corporate repositories (Pridesys)                     - Personal repositories (Aidly)
   - Office GitHub identity & SSH keys                     - Personal GitHub identity & SSH keys
   - Office documentation & servers                        - Personal servers & side projects
   - Private memory namespace:                             - Private memory namespace:
     ~/.local/share/agent-memory/office                      ~/.local/share/agent-memory/personal
           │                                                         │
           └────────────────────────────┬────────────────────────────┘
                                        │
                                        ▼
                                MCP SERVICE LAYER
                      (Scoped by Active Project Manifest)
                                        │
                                        ▼
                           MULTI-CLIENT ADAPTERS
                 Antigravity  │  Claude Code  │  Cursor  │  Codex
```

---

## Repository Layout

```
personal-ai-engineering-workbench/
├── README.md                          # Workbench overview & quickstart
├── AGENTS.md                          # Workbench core operating instructions
├── core/
│   ├── GLOBAL_RULES.md                # 7 non-negotiable agent operating rules
│   ├── SECURITY_POLICY.md             # Threat model, isolation pillars & server gates
│   ├── DEVELOPMENT_GUIDELINES.md      # TDD, verification loops & clean code standards
│   └── MEMORY_POLICY.md               # Private vs global namespace elevation framework
├── profiles/
│   ├── office/
│   │   ├── profile.yaml               # Office environment profile (Pridesys)
│   │   └── mcp.yaml                   # Office scoped MCP tool configurations
│   └── personal/
│       ├── profile.yaml               # Personal environment profile (Aidly)
│       └── mcp.yaml                   # Personal scoped MCP tool configurations
├── templates/
│   ├── project/
│   │   ├── AGENTS.md                  # Project-level AGENTS.md
│   │   ├── project.yaml               # .agent/project.yaml metadata manifest
│   │   ├── CONTEXT.md                 # Architecture & domain context template
│   │   ├── DECISIONS.md               # Architecture Decision Records (ADR) template
│   │   └── SERVER_RUNBOOK.md          # Controlled server operations & runbook
│   └── memory/
│       └── MEMORY_TEMPLATE.md         # Structured memory entry schema
├── schemas/
│   ├── project.schema.json            # JSON schema for .agent/project.yaml validation
│   └── server.schema.json             # JSON schema for server manifests
├── scripts/
│   ├── init-workspace.sh              # 1-command workspace & Git includeIf setup
│   ├── create-project.sh              # Bootstraps isolated project minds
│   ├── verify-project.sh              # 8-point identity & boundary verifier
│   └── switch-profile.sh              # Active profile detector & environment switch
├── adapters/
│   ├── antigravity/                   # Antigravity native configuration & skill links
│   ├── claude-code/                   # Claude Code CLAUDE.md & .mcp.json generator
│   ├── cursor/                        # Cursor .cursorrules adapter
│   └── codex/                         # Codex layered AGENTS.md guide
├── memory/
│   └── global/                        # Universal, domain-agnostic engineering patterns
│       ├── coding-preferences.md
│       ├── engineering-patterns.md
│       └── security-principles.md
├── mcp/                               # Custom Agent Workspace MCP service
└── docs/
    ├── ARCHITECTURE.md                # Multi-tier system architecture
    ├── SECURITY.md                    # Zero-leakage threat model
    └── SETUP.md                       # Complete setup & onboarding guide
```

---

## Key Guarantees

1. **Zero Knowledge Leakage:** Office business logic, database schemas, and endpoints can never leak into personal repositories or prompts.
2. **Cryptographic Identity Separation:** Separate SSH keys (`id_ed25519_github_office` vs `id_ed25519_github_personal`) and automated Git conditional includes (`includeIf`).
3. **8-Point Identity Gate:** If an agent cannot verify the current project's identity, remote origin, and active Git user, **all write operations are blocked**.
4. **Controlled Memory Evolution:** Agents cannot write assumptions to memory without explicit human approval.
5. **Production Server Safety:** Production server access is strictly read-only by default. Mutations (restart, migration, deploy) require explicit confirmation.

---

## Quick Start (Phase 1)

### 1. Initialize Workspaces and Git Identities
```bash
./scripts/init-workspace.sh
```
This automatically configures directory skeletons, Git conditional identity files (`~/.config/git/office.inc`, `personal.inc`), and patches `~/.gitconfig` with `includeIf`.

### 2. Scaffold an Isolated Project Mind
```bash
# Create an office project
./scripts/create-project.sh --profile office --name pride-erp-frontend

# Create a personal project
./scripts/create-project.sh --profile personal --name aidlypms
```

### 3. Verify Identity & Isolation
```bash
cd ~/Development/Office/pride-erp-frontend
/home/asibul/app/features/mcp/personal-ai-engineering-workbench/scripts/verify-project.sh
```

---

## Roadmap

- [x] **Phase 1: Foundation (Current)** — Core repository, global rules, project templates, Git `includeIf` automation, SSH separation, verification scripts, and client adapters.
- [ ] **Phase 2: Project Intelligence** — Automatic context loading, memory-update proposal generators, and SQLite sync.
- [ ] **Phase 3: Agent Workspace MCP** — Standalone MCP server enforcing repository root sandboxing and active project memory resolution.
- [ ] **Phase 4: Server Intelligence** — Docker management, health checks, log inspection, and human approval cards.
- [ ] **Phase 5: Self-Improvement** — Automated evaluation tests, pattern extraction, and ADR governance.
- [ ] **Phase 6: Portability** — 1-command installer for fresh Ubuntu / Linux systems with secure credential onboarding.
