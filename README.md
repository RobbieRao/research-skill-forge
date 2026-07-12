# Research Skill Forge

Research Skill Forge is a local-first supply chain for research Agent Skills. It watches upstream repositories, indexes `SKILL.md` files, detects overlap and conflicts, creates provenance-aware fusion proposals, and compiles approved changes into a stable personal Skill repository.

The application does **not** load arbitrary GitHub content into an active agent session. Upstream repositories are treated as untrusted data. Only reviewed, validated, Git-committed personal Skills are deployed.

## What works

- Import GitHub repositories, repository subpaths, local folders, ZIP files, and `.skill` packages.
- Index large repositories incrementally without running upstream hooks or scripts.
- Search and inspect upstream Skills, licenses, commits, capabilities, and risks.
- Generate deterministic proposals or use local Codex/Claude CLI structured analysis.
- Review duplicate, complement, replacement, conflict, venue-variant, and unsafe/outdated proposals.
- Apply approved proposals inside an isolated Git worktree.
- Validate Agent Skills metadata, relative references, and progressive-disclosure size warnings.
- Commit and atomically deploy personal Skills to `.agents`, Codex, and Claude directories.
- Roll back compiled changes with `git revert`.
- Run daily upstream checks from the local daemon.

## Quick start

Requires Node.js 22.13 or newer, Git, and optionally an authenticated Codex or Claude CLI.

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173).

Initialize and index from the command line:

```bash
npm run cli -- init
npm run cli -- sync --all
```

The default configuration recognizes the existing RobbieV Agent Skills knowledge-base directory when it exists. Other users get a private data directory under `~/.research-skill-forge`.

## Local architecture

- Browser UI: React, TypeScript, Vite, TanStack Query.
- Local daemon: Fastify bound to `127.0.0.1`.
- Durable metadata: SQLite in WAL mode.
- Canonical output: a separate Git repository containing personal Skills.
- AI analysis: ephemeral, read-only Codex or Claude CLI structured calls.

No account or hosted AI service is required.

## Security

Imported sources are never executed. Git hooks and submodules are disabled during clone/fetch. Archive imports reject absolute paths, traversal, symlinks, excessive file count, and excessive expanded size. AI analysis receives upstream content as explicitly untrusted data and cannot write to the personal Skill repository.

See [SECURITY.md](SECURITY.md) before reporting a vulnerability.

## License

Application code is licensed under Apache-2.0. Imported Skill content retains its original license and provenance. License-risk content may be used privately after explicit approval, but public export must exclude it unless the user records an override.
