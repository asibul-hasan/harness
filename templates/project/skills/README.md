# On-Demand Project Skills

Keep `AGENTS.md` lean. Place heavy, task-specific workflows (e.g. database migrations, Docker deployments, release checklists) in modular skill folders here so agents only load them when relevant:

```text
.agent/skills/
├── db-migration/
│   └── SKILL.md
└── release-check/
    └── SKILL.md
```

Each `SKILL.md` should include YAML frontmatter (`name`, `description`) describing when to load it, followed by concise execution steps and verification commands.
