# Project Technical Context

## 1. Overview & Business Domain
- **Product Name:** [Insert Product Name]
- **Target Audience:** [Office internal users / External customers / Personal tooling]
- **Primary Objective:** [One-paragraph summary of what the system does]

---

## 2. Architecture & Data Flow
- **Architecture Style:** [e.g., Clean Architecture, Modular Monolith, Microservices]
- **Entry Points:**
  - Web UI / App: `[e.g., src/app or web/]`
  - API Routes: `[e.g., src/api or controllers/]`
  - Background Workers: `[e.g., workers/ or jobs/]`
- **Data Persistence:**
  - Primary DB: `[PostgreSQL / MySQL / SQLite]`
  - Migrations: `[Prisma / Alembic / Flyway]`
  - Caching / Queue: `[Redis / BullMQ / Celery]`

---

## 3. Key Dependencies & Integrations
- Internal Packages: `[...]`
- Third-Party APIs: `[...]`

---

## 4. Environment Variables & Configuration
- Configuration template located at: `.env.example`
- Required variables:
  - `DATABASE_URL`: Connection string
  - `APP_PORT`: Server port
  - `APP_ENV`: `development` | `staging` | `production`

> **Note:** Actual `.env` files are strictly gitignored and must never be committed.
