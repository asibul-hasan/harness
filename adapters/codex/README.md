# Codex Client Adapter

This adapter connects the Personal AI Engineering Workbench to **Codex**.

---

## 1. Native AGENTS.md Support

Codex natively reads `AGENTS.md` at the repository root and honors layered instruction hierarchies.
No symlinks are necessary for instruction ingestion:
- Root: `AGENTS.md`
- Subdirectories: optional localized `AGENTS.md`

---

## 2. Configuration & Isolation

Launch Codex strictly within the leaf repository directory:
```bash
cd ~/Development/Personal/aidlypms
codex
```
Codex will ingest `AGENTS.md` and read `.agent/project.yaml` to establish identity before running commands.
