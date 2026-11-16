# Architectural Decision Records (ADRs)

Keep a persistent chronological record of architectural, structural, and technical decisions made for this project.

---

## ADR Template

```markdown
### ADR-001: [Short Title of Decision]

- **Status:** Proposed | Accepted | Deprecated | Superseded
- **Date:** YYYY-MM-DD
- **Decision Makers:** [Names or Agents]
- **Context:** What was the problem or requirement triggering this decision?
- **Decision:** What solution was chosen?
- **Consequences:**
  - Positive outcomes:
  - Trade-offs / downsides:
```

---

## Decision Log

### ADR-000: Initialize Project Architecture
- **Status:** Accepted
- **Date:** 2026-11-16
- **Context:** Project initialized under the Personal AI Engineering Workbench with isolated mind and strict boundary controls.
- **Decision:** Adopt standardized project layout with `.agent/project.yaml`, local verification loop, and isolated memory namespace.
- **Consequences:** Ensures zero context leakage and clean reproducible development.
