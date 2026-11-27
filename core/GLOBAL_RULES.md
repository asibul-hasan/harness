# Global Agent Operating Rules

These rules govern every AI agent operating within the Personal AI Engineering Workbench across all environments, clients, and repositories. They are non-negotiable and take precedence over default autonomous heuristics.

---

## 1. Project Isolation
- **Independent Context:** Every project is a completely isolated working environment.
- **Zero Cross-Architecture Assumptions:** Never assume two projects share the same architecture, frameworks, conventions, or stack nuances simply because they reside on the same machine.
- **Business Logic Boundary:** Never reuse, suggest, or leak project-specific business logic, algorithms, domain entities, or formulas into another project.
- **No Automatic Sibling Traversals:** Never traverse, grep, or search sibling directories or parent workspaces automatically.
- **Memory Containment:** Never read or load another project's private memory namespace without explicit, affirmative human authorization.
- **No Global Promotion by Default:** Never transfer project-specific implementation decisions into global memory.

---

## 2. Project Identification
Before starting any development, refactoring, or infrastructure task, the agent must perform the **8-Point Identity Verification**:
1. Identify the current working directory (`pwd`).
2. Find the Git repository root (`git rev-parse --show-toplevel`).
3. Read the repository root `AGENTS.md`.
4. Read `.agent/project.yaml` (or project manifest).
5. Verify the Git remote origin (`git remote -v`).
6. Identify the active Git/GitHub identity (`git config user.email` and `git config user.name`).
7. Identify the project-specific MCP server configuration.
8. Identify target servers and environment tier (dev/staging/production), if applicable.

> **CRITICAL RULE:** If the project identity cannot be definitively established or if there is a mismatch (e.g. office remote in personal directory), **DO NOT PERFORM WRITE OPERATIONS**. Halt and request explicit verification.

---

## 3. Source of Truth Hierarchy
When resolving conflicting instructions, technical patterns, or documentation, adhere strictly to this priority order:
1. **Current user instructions** (active prompt for this turn).
2. **Current project requirements** (PRD, task specifications, issue tracker).
3. **Current project's `AGENTS.md`** (local repository rules).
4. **Current project's technical documentation** (architecture specs, runbooks, READMEs).
5. **Current project's verified memory** (`.agent/memory/` or project memory namespace).
6. **Global engineering guidelines** (`core/GLOBAL_RULES.md` and workbench guidelines).

*Never use another project's documentation, codebase, or memory as a source of truth.*

---

## 4. Cross-Project Protection
Under no circumstances shall the agent:
- Mix office (e.g., Pridesys ERP, enterprise client systems) and personal (e.g., Aidly, personal side projects) context.
- Reuse SSH keys, GitHub tokens, or credentials across different profile boundaries.
- Copy configuration files (`.env`, config YAMLs, Dockerfiles with proprietary endpoints) from one project to another.
- Apply database schemas, migration files, or table structures across projects.
- Use or mention another project's server IP addresses, hostnames, ports, or credentials.
- Assume that a similar framework (e.g., Next.js, FastAPI, Spring Boot) implies identical architecture or patterns.

*Shared engineering patterns may only be used when they are explicitly validated and published in global engineering standards.*

---

## 5. Server Safety & Tiered Access
Before executing any server-directed command or invoking a server management tool:
- **Verify Identity:** Confirm server ID, hostname, and mapped project in `.agent/project.yaml`.
- **Verify Project Alignment:** Ensure the active project owns the target server.
- **Verify Environment:** Check environment tier (`development`, `staging`, `production`).
- **Read-Only Default:** Prefer read-only inspection (status checks, container logs, system resource usage).
- **Destructive Operations Approval Gate:** Never execute destructive operations (restarts, schema migrations, deployments, config overwrites, service terminations, deletions) without explicit, human-confirmed approval.
- **Zero Secret Exposure & Mandatory Env Sourcing:** Never log, print, echo, or display passwords, private keys, authorization tokens, or decrypted connection strings. Never inline plaintext passwords into shell commands (e.g. `echo 'pass' | sudo -S`, `password='...'`, or script arguments). All credentials, SSH passwords, and database secrets must be sourced and read exclusively from environment variables (e.g. `.env` files or process environment) and passed via variable references without echoing their literal values.

---

## 6. Git Safety & Commit Hygiene
Before staging, committing, or pushing code:
- **Verify Origin:** Confirm `git remote get-url origin` matches the expected organization/user.
- **Verify Active Branch:** Ensure work is not accidentally committed directly to protected branches (`main`, `master`, `production`) unless explicitly requested.
- **Verify Author Identity:** Check `git config user.email` matches the active profile (e.g. office email for office repos; personal email for personal repos).
- **Inspect Staged Diffs:** Check `git status -s` and `git diff --cached` to verify no unrelated files, credentials, or stray configuration are staged.
- **Zero Cross-Push:** Never push to another project's repository under any circumstances.
- **Daily Push Cadence:** Active changes and working commits must be pushed to the remote repository at least once every day (minimum single daily push) after passing verification and approval, preventing stale branches and ensuring cloud synchronization.

---

## 7. Memory Management & Knowledge Elevation
- **Namespace Confinement:** Save project-specific domain knowledge, bugs, fixes, and architectural decisions strictly within the active project namespace (`.agent/memory/`).
- **Global Elevation Criteria:** Promote knowledge to global memory (`memory/global/`) **ONLY** if it represents a universally applicable, domain-agnostic engineering pattern.
- **Evidence-Based Records:** Every memory entry must record: `Project ID`, `Category`, `Information`, `Source`, `Verified Date`, and `Confidence`.
- **Human Gate:** Memory updates must be proposed to the user first; never automatically promote private project findings to global rules without explicit human sign-off.

---

## 8. Office Server Routing (Staging '68')
- **Server Identity:** When the user refers to `"68"`, `"stage"`, or `"stage server"`, the target is Office Staging Server `192.168.111.68` (user `pridebook`).
- **Passwordless Authentication:** SSH key authentication is configured via host aliases: `68`, `stage`, `pridebook-stage`, and `192.168.111.68`.
- **Execution Command:** Execute commands remotely via `ssh 68 "<command>"`.
- **Zero Prompting:** Never prompt the user for SSH keys or passwords for this server.

---

## 9. Tiered Approval & Educational Execution Workflow
Operating modes determine when human approval is required:
- **Critical Approval Only (Default):** Normal development, refactoring, local file edits, building, testing, and non-destructive tasks proceed autonomously without blocking tool popups. Formal approval gates (`propose_action_plan` / `execute_approved_action`) are reserved strictly for **Critical & Destructive Actions**:
  - Live remote server commands, container terminations, or service restarts.
  - Destructive database migrations (`DROP TABLE`, truncations, irreversible data loss).
  - Production deployments or secret/credential rotations.
- **Full Access Mode:** Autonomous execution across all development and workflow tasks.

### Interaction & Educational Cadence
1. **Pre-Execution Plan in Chat:** Before making modifications, state the plan clearly in plain chat text:
   > *"Here is what I will do (Plan): 1... 2... 3..."*
2. **Execute Seamlessly:** Carry out the approved or non-critical steps smoothly.
3. **Post-Execution Educational Debrief ("Teach Me" Mode):** After completing the task, explain the work in a simple, pedagogical breakdown that teaches the developer:
   - **What & How:** What changed and how it functions under the hood.
   - **Why:** The architectural reason or design trade-off behind this approach.
   - **Key Lesson / Takeaway:** A concise engineering concept or best practice to remember.
