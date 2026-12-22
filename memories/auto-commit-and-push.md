# Auto Commit and Push to GitHub

- **Rule:** After every verified change in `cultivation-tracker`, automatically stage, create a Conventional Commit, and `git push origin main` (or active branch) to `https://github.com/AhmedYasser332/cultivation-tracker`.
- **Source:** Direct user instruction (`2026-12-22`), also codified in `AGENTS.md`.
- **Guardrail:** Verify no secrets/env files are staged and that unit tests/typecheck/syntax checks pass before pushing.
