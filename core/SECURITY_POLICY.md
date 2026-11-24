# Security Policy: Zero Knowledge Leakage & Process Sandboxing

## 1. Threat Model & Security Objectives
The Personal AI Engineering Workbench operates under a strict multi-tenant mental model:
- **Tenant A: Office (Enterprise / Employer / Client Work - e.g. Pridesys)**
- **Tenant B: Personal (Personal Products, Open Source, Experiments - e.g. Aidly)**

The primary security threat is **Cross-Tenant Knowledge Leakage** via:
1. **Context Contamination:** An LLM agent carrying proprietary office schemas, endpoints, or code into a personal project session, or vice versa.
2. **Credential Confusion:** Committing to an office repository with a personal identity, or using office SSH credentials on personal repositories.
3. **Overprivileged MCP Execution:** An agent running with arbitrary shell/filesystem access across the whole machine (`~` or `/`), accidentally reading secrets from another workspace.
4. **Unregulated Server Actions:** An agent triggering state-altering or destructive actions on staging or production systems based on autonomous assumptions.

---

## 2. The Four Pillars of Isolation

```
+-----------------------------------------------------------------------------------------+
|                                    OPERATING SYSTEM                                     |
|  Physical Directory Segregation: ~/Development/Office/  vs  ~/Development/Personal/     |
+-----------------------------------------------------------------------------------------+
       |                                                                   |
       v                                                                   v
+-----------------------------+                             +-----------------------------+
|        OFFICE PROFILE       |                             |       PERSONAL PROFILE      |
| - Identity: office email    |                             | - Identity: personal email  |
| - SSH: id_ed25519_office    |                             | - SSH: id_ed25519_personal  |
| - Git Remote: github-office |                             | - Git Remote: github-pers.  |
| - Memory: memory/office/    |                             | - Memory: memory/personal/  |
| - Servers: Prod (Read-only) |                             | - Servers: Personal infra   |
+-----------------------------+                             +-----------------------------+
       \                                                                   /
        \                                                                 /
         v                                                               v
    +-------------------------------------------------------------------------+
    |                        SECURITY ENFORCEMENT ENGINE                      |
    |  - Git includeIf conditional config                                     |
    |  - MCP Server Workspace Root Sandboxing (no path traversal outside root)|
    |  - Human-in-the-Loop approval gate for mutations & elevations           |
    +-------------------------------------------------------------------------+
```

### Pillar 1: Physical Directory Isolation
- Coding agents must **never** be launched with the user's home directory (`~`) or a shared parent folder (e.g. `~/Development`) as the active workspace root.
- The agent must always be launched scoped to the single repository folder (e.g., `cd ~/Development/Office/pride-erp-frontend`).
- Filesystem MCP servers must enforce root-level jail boundaries; attempts to access `../` beyond the repository root must fail closed.

### Pillar 2: Cryptographic Identity Isolation
- Separate SSH keypairs for each profile:
  - Office: `~/.ssh/id_ed25519_github_office`
  - Personal: `~/.ssh/id_ed25519_github_personal`
- Multi-host SSH configuration with `IdentitiesOnly yes` to prevent SSH agent key probing or fallback.
- Conditional Git configuration (`[includeIf "gitdir:..."]`) to automatically inject `user.name`, `user.email`, and commit signing keys per filesystem path.
- Independent GitHub CLI configurations using `GH_CONFIG_DIR`.

### Pillar 3: Memory Namespace Boundary
- Memory files (`.agent/memory/`) remain private to the repository.
- Shared global knowledge (`memory/global/`) contains only domain-neutral architectural patterns, naming conventions, and linting standards.
- No automated memory indexing tool may index across profile boundaries without explicit, run-time user authorization.

### Pillar 4: Tiered Server Access & Destructive Gate
Server profiles enforce least-privilege operations:

| Tier | Environment | Default Agent Permissions | Allowed Actions | Disallowed Autonomous Actions |
|---|---|---|---|---|
| **Tier 1** | Development | Read / Write | Inspect, restart local container, hot-reload | Deletion of shared databases |
| **Tier 2** | Testing / CI | Controlled Read / Write | Run test suites, build images | Overwriting base environment configs |
| **Tier 3** | Staging | Read / Controlled Execute | Fetch logs, health check, inspect containers | Trigger migrations, direct shell access |
| **Tier 4** | Production | **Strict Read-Only** | Container status, health check, tail logs | **Shell, restart, deploy, DDL/DML, drop** |

> **Mandatory Rule:** In Tier 4 (Production), the agent is restricted to read-only diagnostics by default. Any elevated action (`restart`, `deploy`, `migrate`) requires an explicit prompt confirming the server alias, environment, command diff, and user confirmation.

---

## 3. Secret Management & Redaction Standards
1. **Never Commit Secrets:** `.env`, `.env.*`, `credentials.json`, `*.pem`, `*.key` are strictly ignored by `.gitignore`.
2. **Never Echo or Inline Secrets:** The agent and MCP tools must never print, dump, display, or inline plaintext credentials in command-lines (`echo '<pass>' | sudo -S`, `sshpass -p '<pass>'`, `password='...'`), tool responses, summaries, or artifacts.
3. **Mandatory Environment Sourcing:** All credentials, SSH passwords, and database secrets must be read and sourced exclusively from environment variables (e.g. from `.env` files or system environment) and referenced as variable expansions (`"$VAR"`) without echoing their literal values.
4. **Sanitized Error Reporting:** When command execution fails, stack traces containing API keys, tokens, or private endpoints must be masked before inclusion in logs or memory.
