# Zero-Token Project Runbook Scripts

Place recurring, deterministic read-only checks and diagnostic commands here (e.g., health probes, log tailing, schema parity checks, read-only DB inspection) so agents can execute a single script instead of re-deriving multi-line commands on every session.

## Rules
- **Read-only by default:** Never place destructive or mutating production commands here without explicit human confirmation gates.
- **No hardcoded secrets:** Always source credentials from environment variables or `.env` (never commit secrets).
- **Idempotent & quiet:** Print concise pass/fail or structured status output to minimize token usage.
