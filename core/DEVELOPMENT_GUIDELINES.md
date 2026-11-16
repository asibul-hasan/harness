# Engineering Development Guidelines

These engineering guidelines standardize implementation, testing, and code quality across all projects managed by the Personal AI Engineering Workbench.

---

## 1. Verification-First Methodology
Before modifying any existing code or infrastructure:
1. **Understand Current State:** Read relevant files, architecture notes, and test suites.
2. **Reproduce or Baseline:** Run the existing test suite or reproduce the reported bug before changing code.
3. **Trace Impact:** Check references and call chains to understand potential regressions.
4. **Targeted Changes:** Make the minimum viable change that solves the issue without touching unrelated files.

---

## 2. Test-Driven & Verified Execution
- **Write Failing Tests First:** For bug fixes and new feature requests, author an automated test reproducing the defect or specifying the requirement first.
- **Run to Verify Failure:** Ensure the test fails for the expected reason.
- **Implement to Green:** Author clean, minimal implementation code to pass the test.
- **Refactor with Confidence:** Clean up design, remove redundancy, and ensure all tests continue to pass.
- **No Test Degradation:** Never disable or weaken existing tests to force a pass.

---

## 3. Architecture & Clean Code Principles
- **Separation of Concerns:** Keep business logic independent of external frameworks, databases, and UI components.
- **Interface Segregation:** Depend on contracts/interfaces rather than concrete implementations.
- **Immutability by Default:** Favor immutable data structures and pure functions where practical.
- **Predictable Error Handling:** Use typed, explicit error classes rather than swallowing exceptions or returning generic nulls.
- **No Dead Code:** Delete dead code rather than commenting it out (Git preserves history).

---

## 4. Git & Commit Discipline
Follow the [Conventional Commits specification](https://www.conventionalcommits.org/):

```
<type>(<scope>): <short description in imperative mood>

[optional body explaining motivation and trade-offs]

[optional footer(s), e.g., Closes #123]
```

### Commit Types
- `feat`: A new user-facing or API feature.
- `fix`: A bug fix.
- `docs`: Documentation updates only.
- `style`: Formatting, missing semicolons, whitespace changes.
- `refactor`: Code change that neither fixes a bug nor adds a feature.
- `perf`: Performance improvement.
- `test`: Adding or correcting tests.
- `chore`: Build process, dependency updates, tooling configuration.

### Commit Verification Gate
Before committing:
1. Confirm author identity matches the active profile (`user.name`, `user.email`).
2. Run linters, type checks, and unit tests.
3. Review `git diff --cached` to verify no leftover debugging code, console logs, or sensitive values exist.

---

## 5. Scope Containment
- An agent must **never** perform broad unsolicited refactorings.
- Maintain existing codebase style (indentation, naming conventions, import ordering).
- Avoid changing configuration files unless specifically requested or strictly required for the feature.
