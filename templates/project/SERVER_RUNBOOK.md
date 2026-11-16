# Server Runbook & Operational Boundaries

> **CRITICAL SECURITY NOTICE:** AI agents must adhere to the read-only default for production servers. Destructive commands or modifications require explicit affirmative human confirmation.

---

## 1. Authorized Servers for this Project
Listed in `.agent/project.yaml`.

| Server ID | Host Alias | Environment | Access Mode | Approval Gate |
|---|---|---|---|---|
| `sample-staging` | `sample-stage` | Staging | Read/Write (Restricted) | Migrations & Restarts require user confirm |
| `sample-production` | `sample-prod` | Production | **Strict Read-Only** | All mutations require explicit approval |

---

## 2. Allowed Diagnostic Commands (Read-Only)
The agent may run these commands to inspect system state:
```bash
# Docker / Container health
docker ps --filter "name=sample-"
docker logs --tail 100 sample-backend
docker stats --no-stream

# System resource checks
df -h
free -m
uptime

# Application probes
curl -I https://api.sample.example.com/healthz
```

---

## 3. Restricted Operations (Approval Required)
The following actions must **never** be executed autonomously. The agent must pause and present an approval card:
- Container restart or stop (`docker restart`, `docker compose down`)
- Database migrations (`npm run db:migrate`, `alembic upgrade head`)
- Configuration file edits on the remote server
- Deployments or pulling new container images
- Direct shell execution (`ssh ... /bin/bash`)
