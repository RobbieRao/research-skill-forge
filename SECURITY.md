# Security policy

Research Skill Forge processes untrusted repositories and archives. Please report path traversal, symlink escape, command execution, CSRF, provenance loss, deployment overwrite, and prompt-injection vulnerabilities privately before public disclosure.

## Invariants

- Bind the local API only to `127.0.0.1`.
- Require a same-site session cookie and CSRF header for mutations.
- Never run imported hooks, scripts, installers, package managers, or submodules.
- Reject archive paths outside the quarantine directory.
- Keep AI analysis read-only and require structured output.
- Generate writes through the deterministic compiler in an isolated Git worktree.
- Refuse compilation when the personal repository has uncommitted changes.
- Preserve the previously deployed version when atomic deployment fails.

Do not include private manuscripts, repository contents, access tokens, or personal Skill data in vulnerability reports.
