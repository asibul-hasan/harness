# Personal AI Engineering Workbench: Core Agent Operating Instructions

> **META REPOSITORY NOTICE:** This repository (`personal-ai-engineering-workbench`) is your portable, generic agent infrastructure. It contains your global engineering intelligence, profile definitions, schemas, automation scripts, and client adapters.
>
> **CRITICAL RULE:** NEVER commit company source code, private business documentation, production credentials, SSH keys, or project-specific memory into this repository.

---

## 1. Operating Rules for this Repository
When editing or developing this workbench:
1. **Rule Ingestion:** Always adhere to [core/GLOBAL_RULES.md](file:///home/asibul/app/features/mcp/personal-ai-engineering-workbench/core/GLOBAL_RULES.md) and [core/SECURITY_POLICY.md](file:///home/asibul/app/features/mcp/personal-ai-engineering-workbench/core/SECURITY_POLICY.md).
2. **Schema Conformance:** Any modification to templates (`templates/project/project.yaml`) must strictly conform to [schemas/project.schema.json](file:///home/asibul/app/features/mcp/personal-ai-engineering-workbench/schemas/project.schema.json).
3. **Script Verification:** Any updates to scripts in `scripts/` must be tested for POSIX compliance (`set -euo pipefail`) and verified using `bash -n <script>`.
4. **Client Portability:** Maintain zero vendor lock-in. All core security features, Git boundaries, and memory schemas must remain executable by standard Linux tools and standard MCP clients.

---

## 2. Directory Navigation
- Core Policies: `core/`
- Environment Profiles: `profiles/`
- Project & Memory Templates: `templates/`
- Validation Schemas: `schemas/`
- Shell Tooling: `scripts/`
- Client Adapters: `adapters/`
- MCP Server Scaffolding: `mcp/`
- Architecture & Security Docs: `docs/`
