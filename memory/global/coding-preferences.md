# Global Memory: Coding Preferences

Universal coding conventions that apply across languages and frameworks.

---

### [pref-001] Strict Typing and Defensive Validation
- **Category:** coding
- **Information:** Always enable strict mode in TypeScript, strict typing in Python (mypy/pydantic), and leverage compiler checks in Go/Rust/C#. Validate all external inputs at the boundary using schema parsers (Zod, Pydantic, etc.).
- **Source:** Global Engineering Baseline
- **Verified Date:** 2026-11-16
- **Confidence:** verified

---

### [pref-002] Minimalist Context-Preserving Edits
- **Category:** coding
- **Information:** Avoid wholesale file rewrites when making small bug fixes or adding minor functions. Keep changes localized to maintain git blame history and simplify peer review.
- **Source:** Global Engineering Baseline
- **Verified Date:** 2026-11-16
- **Confidence:** verified

---

### [pref-003] Self-Documenting Naming Conventions
- **Category:** coding
- **Information:** Favor descriptive function and variable names over cryptic abbreviations. Use verbs for functions (`calculateTotal`, `verifyRemoteOrigin`) and nouns for entities (`projectManifest`, `userProfile`).
- **Source:** Global Engineering Baseline
- **Verified Date:** 2026-11-16
- **Confidence:** verified
