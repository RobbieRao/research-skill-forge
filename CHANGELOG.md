# Changelog

All notable changes to Research Skill Forge are documented here.

## [0.1.0] - 2026-07-12

### Added

- Local React dashboard and Fastify daemon bound to `127.0.0.1`.
- SQLite WAL schema for sources, snapshots, capabilities, rule atoms, proposals, decisions, evaluations, deployments, and jobs.
- Safe GitHub, local directory, ZIP, and `.skill` import paths.
- Large-repository indexing, FTS5 search, version snapshots, and upstream update checks.
- Deterministic and optional Codex/Claude structured fusion analysis.
- Three-column fusion lab with provenance, license, confidence, tests, and editable patches.
- Isolated Git worktree compilation, deterministic validation, atomic deployment, and rollback.
- macOS launchd installer, bilingual UI controls and documentation, security policy, and contribution guide.

### Security

- Git hooks and submodules disabled for imported repositories.
- Archive traversal, absolute paths, symlinks, excessive expansion, and partial imports rejected.
- HttpOnly local sessions, CSRF validation, strict local CORS, and read-only AI analysis.
