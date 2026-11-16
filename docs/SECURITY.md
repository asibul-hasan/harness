# Security & Threat Model: Zero Knowledge Leakage

## 1. Threat Vectors Addressed

### Vector 1: Prompt Context Contamination
- **Risk:** An LLM agent retains or references code, business entities, or database structures from an office project when answering a prompt in a personal project.
- **Mitigation:**
  - Launching the agent inside the project root prevents parent directory discovery.
  - Sibling repository crawling is explicitly prohibited by rule 1 of `GLOBAL_RULES.md`.
  - Memory databases are physically isolated per `project_id`.

### Vector 2: Git Identity Confusion & Contaminated Commits
- **Risk:** Committing proprietary office code with a personal email, or pushing personal projects under an office corporate identity.
- **Mitigation:**
  - `git config --global user.useConfigOnly true` prevents Git from falling back to system defaults.
  - `includeIf "gitdir:~/Development/Office/"` loads `~/.config/git/office.inc`.
  - `includeIf "gitdir:~/Development/Personal/"` loads `~/.config/git/personal.inc`.
  - `scripts/verify-project.sh` aborts write tasks if active email does not match `project.yaml`.

### Vector 3: Overprivileged Server Actions
- **Risk:** Agent autonomously restarting production servers, running drop table statements, or triggering broken deployments.
- **Mitigation:**
  - Production servers are configured as **Strict Read-Only** by default.
  - Destructive commands (`restart`, `migrate`, `deploy`) require explicit human interactive approval.
  - Server credentials and private keys are never stored in plain YAML or Markdown files.

---

## 2. Cryptographic SSH Isolation Mechanics

In `~/.ssh/config`:
```ssh
Host github-office
    HostName github.com
    User git
    IdentityFile ~/.ssh/id_ed25519_github_office
    IdentitiesOnly yes

Host github-personal
    HostName github.com
    User git
    IdentityFile ~/.ssh/id_ed25519_github_personal
    IdentitiesOnly yes
```

### Why `IdentitiesOnly yes` is critical:
Without `IdentitiesOnly yes`, the SSH client will present every key loaded in the `ssh-agent` in sequence. If GitHub accepts the wrong key first, commits will be attributed to the wrong account or fail authentication.
