# Global Memory: Security Principles

Universal, non-negotiable security principles.

---

### [sec-001] Principle of Least Privilege
- **Category:** server
- **Information:** Development and coding agents must run with minimal necessary OS, filesystem, and network permissions. Restrict agent execution boundaries to the active project repository root.
- **Source:** Global Security Standard
- **Verified Date:** 2026-11-16
- **Confidence:** verified

---

### [sec-002] Multi-Tenant Zero-Trust Model
- **Category:** architecture
- **Information:** Treat office and personal projects as mutually untrusted tenants on the same developer workstation. Never allow shared credential stores, shared un-namespaced cache files, or automatic sibling directory scanning.
- **Source:** Global Security Standard
- **Verified Date:** 2026-11-16
- **Confidence:** verified

---

### [sec-003] Human Approval Gate on Mutations
- **Category:** server
- **Information:** Production server actions (restarts, migrations, deployments, container teardowns) must require explicit, affirmative human confirmation specifying target host, environment, and planned command.
- **Source:** Global Security Standard
- **Verified Date:** 2026-11-16
- **Confidence:** verified
