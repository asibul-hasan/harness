# Memory Template

Use this format when proposing new memory records to the user.

---

```markdown
### [<project_id>:<category>:<id>] <Title of Finding>

- **Project ID:** `<project_id>` (e.g., `office-pride-erp` or `personal-aidly`)
- **Category:** `<architecture | business_rule | coding | server | decision>`
- **Information:** `<Clear, concrete explanation of what was learned>`
- **Source:** `<Exact file path and line number, commit SHA, or issue link>`
- **Verified Date:** `YYYY-MM-DD`
- **Confidence:** `<verified | assumed | pending>`

**Implementation Notes / Examples:**
```[language]
// Snippet demonstrating the pattern or constraint
```
```

---

## Memory Categories Guide
- `architecture`: High-level structural rules (service layering, dependency directions, event schemas).
- `business_rule`: Domain-specific invariants (e.g. calculation formulas, validation conditions, status workflows).
- `coding`: Project-specific conventions (e.g. custom error wrappers, naming patterns, ORM peculiarities).
- `server`: Infrastructure, deployment environments, ports, docker configurations, or reverse proxy settings.
- `decision`: Log of why a particular alternative was rejected in favor of the current approach.
