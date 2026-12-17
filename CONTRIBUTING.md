# Contributing

Start with [AGENTS.md](AGENTS.md) and [CODEX_HANDOFF.md](CODEX_HANDOFF.md). Coordinate ownership on a private issue. Keep one feature per branch and one worktree per concurrent worker. Start from the agreed base and preserve uncommitted work.

Use Node 22, npm ci and npx playwright install chromium. Run npm test and capture normal-input gameplay when changing driving or rendering. Include the renderer, hardware, failed commands and limitations. Inspect both working and staged diffs. Credit contributors and document asset licenses.

Use conventional commits. Push and verify each meaningful revision. Request independent review in a PR. Keep main untouched until approval. Tag reviewed versions using semantic versioning and include a changelog, checksums and the tested build.
