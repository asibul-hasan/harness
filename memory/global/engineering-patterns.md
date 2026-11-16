# Global Memory: Engineering Patterns

Universal architecture and design patterns.

---

### [pat-001] Ports and Adapters (Hexagonal Architecture)
- **Category:** architecture
- **Information:** Decouple core domain logic from external drivers (HTTP APIs, CLI, messaging queues) and driven adapters (databases, third-party REST services, filesystem). Enables independent testability with test doubles.
- **Source:** Global Engineering Baseline
- **Verified Date:** 2026-11-16
- **Confidence:** verified

---

### [pat-002] Health Check & Graceful Shutdown
- **Category:** server
- **Information:** All backend services must expose liveness (`/healthz`) and readiness (`/ready`) probes, and handle `SIGTERM` / `SIGINT` signals to flush connection pools, finish in-flight requests, and shut down cleanly within 15-30 seconds.
- **Source:** Production Operations Standard
- **Verified Date:** 2026-11-16
- **Confidence:** verified
