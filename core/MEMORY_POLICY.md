# Memory Management Policy & Knowledge Elevation Framework

## 1. Core Principle: Isolated Project Minds
Knowledge learned within a project must remain quarantined within that project's mind. There is **no monolithic global memory pool**.

- **Global Memory:** Contains only universal, cross-cutting engineering heuristics (e.g., standard Git flows, generic algorithm patterns, clean code principles).
- **Office Memory:** Contains enterprise/client project architecture, proprietary business rules, internal endpoints, server topologies, and organization-specific conventions.
- **Personal Memory:** Contains side-project domain models, individual infrastructure, product roadmaps, and personal coding experiments.

---

## 2. Directory Layout for Memory

```
memory/
├── global/                           # Universal, vendor-neutral engineering memory
│   ├── coding-preferences.md
│   ├── engineering-patterns.md
│   └── security-principles.md
│
├── office/                           # Kept local or in authorized office repository only
│   └── <project-slug>/
│       ├── architecture.md
│       ├── development-rules.md
│       ├── decisions.md
│       └── progress.md
│
└── personal/                         # Kept local or in personal project repository only
    └── <project-slug>/
        ├── architecture.md
        ├── business-rules.md
        ├── decisions.md
        └── progress.md
```

> **Note on Storage:** In Phase 1, project memory is authored in structured Markdown files located inside the project repository at `.agent/memory/`. In Phase 2, this is synchronized with a local SQLite database indexed per project ID.

---

## 3. Required Memory Entry Schema
Every learned fact, architectural decision, or server rule recorded in memory must conform to the following schema:

| Field | Description | Values / Examples |
|---|---|---|
| **`id`** | Unique entry slug | `auth-jwt-refresh-flow`, `db-connection-pool-limit` |
| **`project_id`** | ID of the owning project | `office-pride-erp`, `personal-aidly` |
| **`category`** | Classification of knowledge | `architecture`, `business_rule`, `coding`, `server`, `decision` |
| **`information`** | Concrete knowledge summary | "FastAPI lifespan handlers manage the PostgreSQL pool." |
| **`source`** | Exact origin of knowledge | `file:///src/core/lifespan.py#L15-L35` or PR #42 |
| **`verified_date`** | Date last validated | `YYYY-MM-DD` |
| **`confidence`** | Confidence level | `verified` (confirmed by test/doc), `assumed` (observed once), `pending` (needs human check) |

---

## 4. Controlled Memory-Learning Workflow (Human-in-the-Loop)
An agent must never silently or automatically write assumptions into permanent memory. It must follow the 5-step learning protocol:

```
[1. Work on Current Project]
           │
           ▼
[2. Discover New Insight] ──► (Architecture rule, pattern, fix, server quirk)
           │
           ▼
[3. Prepare Proposed Memory Update]
           │
           ▼
[4. Human Approval Gate] ──► (User verifies correctness & approves target namespace)
           │
           ├────────────────────────────┐
           ▼                            ▼
[5a. Project Memory Namespace]   [5b. Global Memory Namespace]
     (Default destination)            (Only if 100% domain-agnostic)
```

### Protocol Steps:
1. **Work on the Active Project:** Read only the active project's documentation, `.agent/project.yaml`, and `.agent/memory/`.
2. **Discover Insight:** Identify an important pattern, architectural decision, domain rule, or operational constraint.
3. **Formulate Proposed Update:** Author a formatted memory block specifying target category, source evidence, and confidence rating.
4. **Request Human Confirmation:** Present the proposed update to the developer.
5. **Commit to Namespace:**
   - If approved for the project: write to `.agent/memory/<category>.md`.
   - If approved for global reuse: author as an abstract engineering pattern in `memory/global/` stripped of all proprietary identifiers.
