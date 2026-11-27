# Aidly AI — Personal AI Engineering Workbench & Desktop Harness

> **One agent infrastructure, multiple isolated project minds, zero automatic knowledge leakage between projects.**

**Aidly AI Workbench (`asibul-hasan/harness`)** is a portable, project-isolated AI engineering workbench, Model Context Protocol (MCP) server, and local-first desktop/web harness for working safely across separate corporate and personal codebases with AI coding agents (**Claude Code**, **Antigravity**, **Cursor**, **Codex**, and built-in local/cloud LLM sessions).

It addresses a fundamental gap in AI coding workflows: **standard MCP servers grant access to tools and files, but they do not enforce memory isolation, Git identity boundaries, or tiered infrastructure safety across projects.** Aidly AI enforces those boundaries across the operating system, Git configuration, MCP tool protocol, and local harness runtime.

---

## Core Capabilities

- **Project-Isolated Minds (`.agent/`):** Each repository carries its own `.agent/project.yaml`, architectural context, decisions, runbooks, and SQLite FTS5-indexed memory namespace (`.agent/memory/`).
- **8-Point Identity Gate:** Verifies working directory, Git root, `AGENTS.md`, `.agent/project.yaml`, remote origin, active `git config user.email`/`user.name`, MCP scope, and server tier before write operations.
- **Cryptographic Git & SSH Separation:** Isolates corporate and personal profiles via Git conditional includes (`includeIf`) and `IdentitiesOnly yes` SSH host aliases.
- **Scoped Agent Workspace MCP (`@workbench/agent-workspace-mcp`):** Exposes 18 MCP tools over `stdio` for project resolution, FTS5 memory search, human-gated memory promotion (`pending-memory.md`), Git/remote checks, and action-plan approval workflows (`mcp/README.md`).
- **Local Harness Daemon (`@aidly-ai/daemon`):** Node/TypeScript daemon (`127.0.0.1:4310`) bridging the workbench, MCP servers, session storage/compaction, and multi-provider streaming (**Ollama**, **OpenAI** / OpenAI-compatible endpoints, **Anthropic**, and **Google Gemini**) with transient retry/backoff and model entitlement probing.
- **Web & Desktop Harness (`@aidly-ai/web`, `@aidly-ai/desktop`):** React 19 + Vite + Tailwind CSS v4 interface and cross-platform Electron 35 desktop app targeting Windows (`nsis`, `portable`) and Ubuntu/Linux (`AppImage`, `deb`).
- **Multi-Client Adapters (`adapters/`):** Reusable templates and setup guides for **Claude Code** (`CLAUDE.md` symlink + `.mcp.json`), **Antigravity**, **Cursor**, and **Codex**.

---

## Architecture Overview

```
                   PERSONAL AI ENGINEERING WORKBENCH & HARNESS
                                        │
           ┌────────────────────────────┴────────────────────────────┐
           ▼                                                         ▼
    PROFILE / WORKSPACE A                                    PROFILE / WORKSPACE B
   - Separate Git identity & SSH key                        - Separate Git identity & SSH key
   - Scoped .agent/project.yaml                             - Scoped .agent/project.yaml
   - Isolated SQLite FTS5 memory                            - Isolated SQLite FTS5 memory
           │                                                         │
           └────────────────────────────┬────────────────────────────┘
                                        │
                                        ▼
                       AGENT WORKSPACE MCP & LOCAL DAEMON
             (@workbench/agent-workspace-mcp + @aidly-ai/daemon :4310)
                                        │
           ┌────────────────────────────┴────────────────────────────┐
           ▼                                                         ▼
   AIDLY AI WEB / DESKTOP APP                              EXTERNAL CLIENTS
   (@aidly-ai/web + @aidly-ai/desktop)           Claude Code │ Antigravity │ Cursor │ Codex
```

---

## Monorepo Layout

```
harness/
├── package.json                       # npm workspaces root (Node >= 20.19.0)
├── LICENSE                            # MIT License
├── AGENTS.md                          # Core repository operating rules
├── .env.example                       # Local daemon & provider environment template
├── apps/
│   ├── daemon/                        # @aidly-ai/daemon — HTTP/SSE server, LLM providers, MCP bridge
│   ├── web/                           # @aidly-ai/web — React 19 + Vite + Tailwind CSS v4 UI
│   └── desktop/                       # @aidly-ai/desktop — Electron 35 desktop wrapper & packager
├── mcp/                               # @workbench/agent-workspace-mcp — stdio MCP server & FTS5 core
├── core/                              # Non-negotiable global, security, dev & memory policies
├── profiles/                          # Example multi-profile configs (office / personal)
├── templates/                         # .agent/ project & memory markdown/YAML templates
├── schemas/                           # JSON schemas for project.yaml and server manifests
├── scripts/                           # POSIX shell tooling + start-harness.sh / start-desktop.sh
├── adapters/                          # Client adapters (Claude Code, Antigravity, Cursor, Codex)
├── memory/global/                     # Domain-agnostic global engineering patterns
└── docs/                              # Architecture, threat model & setup guides
```

---

## Quick Start

### Prerequisites
- **Node.js** `>= 20.19.0` (Node 24 LTS recommended)
- **Git** and **Bash** (Git Bash on Windows, or standard Bash on Linux/macOS)
- Optional: **Ollama** for zero-key local inference, or API keys in `.env` (copied from `.env.example`) for OpenAI, Anthropic, or Gemini

### 1. Install Dependencies
```bash
npm install
```

### 2. Run the Web Harness (Dev Mode)
Starts `@aidly-ai/daemon` (`http://127.0.0.1:4310`) and `@aidly-ai/web` (`http://localhost:5173`):
```bash
npm run dev
# or via launcher script (checks Node version and installs deps if missing):
./scripts/start-harness.sh
```

### 3. Run the Electron Desktop App
```bash
npm run desktop
# Linux / Ubuntu AppArmor sandbox workaround if needed:
./scripts/start-desktop.sh
```

### 4. Build, Typecheck & Test
```bash
npm run build        # Builds mcp, daemon, web, and desktop
npm run typecheck    # Runs tsc --noEmit across all workspaces
npm test             # Runs Vitest suites in @aidly-ai/daemon and @aidly-ai/web
```

### 5. Package Desktop Installers
```bash
npm run pack:win     # Windows NSIS installer & portable build (electron-builder)
npm run pack:linux   # Linux AppImage & .deb packages (electron-builder)
```

---

## Workbench CLI & Client Adapters

Use the shell scripts in `scripts/` to set up isolated Git/SSH profiles and scaffold `.agent/` minds in any repository:

```bash
# 1. Configure profile directory skeletons & Git includeIf rules
./scripts/init-workspace.sh

# 2. Scaffold an isolated project mind inside a profile
./scripts/create-project.sh --profile personal --name my-project

# 3. Run the 8-point identity & boundary check inside a project
./scripts/verify-project.sh
```

To connect **Claude Code** directly to the scoped MCP server, see [adapters/claude-code/README.md](adapters/claude-code/README.md) (links `CLAUDE.md -> AGENTS.md` and configures `.mcp.json` to launch `mcp/dist/index.js`).

---

## Security & Isolation Guarantees

1. **Zero Knowledge Leakage:** Cross-project context crawling is disallowed; SQLite FTS5 memory indexes are isolated per `project_id`.
2. **Cryptographic Identity Separation:** Separate SSH keys (`IdentitiesOnly yes`) and Git conditional includes (`includeIf`).
3. **8-Point Identity Gate:** Write operations halt if the active project root, remote origin, or Git author email cannot be verified.
4. **Human-Gated Memory & Server Actions:** Memory proposals queue in `pending-memory.md` until approved, and production server mutations require explicit approval plans (`propose_action_plan` / `execute_approved_action`).
5. **Local-First Secrets:** Provider keys stay in gitignored `.env` files or Electron safe storage (`apps/desktop/src/secret-store.ts`), never committed to repositories.

See [docs/SECURITY.md](docs/SECURITY.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full threat model and design specification.

---

## Roadmap

- [x] **Phase 1: Foundation** — Core rules, project/memory templates, JSON schemas, Git `includeIf` automation, SSH separation, verification scripts, and client adapters.
- [x] **Phase 2: Project Intelligence & FTS5 Memory** — SQLite FTS5 indexing (`node-sqlite3-wasm`), `INDEX.md` index-then-read workflow, and pending memory promotion queue.
- [x] **Phase 3: Agent Workspace MCP** — Standalone stdio MCP server (`@workbench/agent-workspace-mcp`) enforcing repository-anchored context and approval gates.
- [x] **Phase 4: Local Daemon, Web & Desktop Harness** — `@aidly-ai/daemon`, `@aidly-ai/web`, and `@aidly-ai/desktop` with multi-provider streaming, entitlement probing, session compaction, and permissions UI.
- [ ] **Phase 5: Distribution & CI** — Automated cross-platform release artifacts (Windows/Linux), standalone npm release of `@workbench/agent-workspace-mcp`, and expanded E2E boundary test coverage.
- [ ] **Phase 6: Ecosystem Polish** — Contributor guides, issue/PR templates, and streamlined 1-command onboarding across Linux, macOS, and Windows.

---

## License

Licensed under the [MIT License](LICENSE).
