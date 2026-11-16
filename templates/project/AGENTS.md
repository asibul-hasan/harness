# Project Agent Instructions

> **NOTICE TO CODING AGENT:** You are operating inside an isolated project repository. Read this file and `.agent/project.yaml` completely before executing any command.

---

## 1. Project Identity & Isolation Verification
Before executing code edits or terminal tasks, confirm:
1. **Working Directory:** Verify this repository is the active workspace root (`git rev-parse --show-toplevel`).
2. **Project Manifest:** Read `.agent/project.yaml` to confirm `project_id`, `profile` (`office` or `personal`), and allowed environments.
3. **Git Identity:** Confirm `git config user.email` matches the required profile email.
4. **Boundary Constraint:** Never scan sibling directories or parent directories. All dependencies, references, and tests must resolve within this repository.

---

## 2. Source of Truth Priority
1. User instructions in the active prompt.
2. `.agent/project.yaml` and `.agent/CONTEXT.md`.
3. This file (`AGENTS.md`).
4. Architecture Decision Records in `.agent/DECISIONS.md`.
5. Local verified project memory in `.agent/memory/`.
6. Global engineering standards from Workbench core.

*Never import documentation, architecture, or schemas from sibling projects.*

---

## 3. Local Verification Loop
Always run the project's local verification suite before committing:
- **Lint / Type Check:** (Refer to `.agent/project.yaml` for exact command)
- **Unit & Integration Tests:** (Refer to `.agent/project.yaml` for exact command)
- **Build Check:** Ensure clean build with zero unhandled warnings.

---

## 4. Server & Infrastructure Safety
- If interacting with project servers, refer to `.agent/SERVER_RUNBOOK.md`.
- Never execute destructive actions (`restart`, `migrate`, `drop`, `deploy`) without explicit human confirmation.
- Read-only diagnostics (`docker ps`, container logs, curl health endpoints) are preferred.

---

## 5. Memory Management
- Learnings, bugs, and verified decisions must be recorded in `.agent/memory/`.
- Format new entries using the Workbench Memory Template.
- Always obtain user approval before writing to permanent memory.
