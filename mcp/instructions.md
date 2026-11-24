# Agent Workspace MCP Server Instructions & Operational Role

## Core Role & Security Mandate
The `agent-workspace-mcp` server governs project identity, memory isolation, and safe server operations across the workbench.

## 1. Zero Plaintext Secret Exposure & Mandatory Environment Sourcing
- **Never Inline Passwords in Commands:** Under NO circumstances should passwords, API tokens, SSH keys, or database credentials be inlined into command-line strings, `echo` statements (e.g. `echo 'password' | sudo -S`), `sshpass -p`, or temporary script arguments.
- **Mandatory Environment Sourcing:** All server passwords, database credentials, and secrets MUST be read and sourced exclusively from environment variables (e.g. from `.env` files or system environment variables).
- **Safe Variable Expansion:** Reference credentials solely through variable references (e.g. `source .env && sudo -S <<< "$SERVER_PASS"`, `SSHPASS="$SERVER_SSH_PASS" sshpass -e ...`), never printing, logging, or exposing their literal values.
- **Process & History Hygiene:** Inlining passwords into shell strings exposes them to process listings (`ps aux`), shell histories (`~/.bash_history`), and execution logs. Always use environment variable passing or file descriptor redirection.

## 2. Server Safety & Human Approval Gate
- **Read-Only Default:** Inspection commands (docker ps, health checks, logs) do not mutate state.
- **Mandatory Plan Approval:** Any mutating, configuration-altering, deployment, or state-changing action MUST be proposed via `propose_action_plan` and approved by the human (`record_user_approval` or explicit confirmation) before calling `execute_approved_action`.
- **Database Boundary:** Treat databases as strictly read-only unless an explicit write plan has been human-approved. Zero schema drops or unverified DDL.
