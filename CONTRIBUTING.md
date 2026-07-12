# Contributing

Start with an issue that describes the user-visible failure mode. Keep the local-first privacy boundary, provenance model, and non-execution rule intact.

Before opening a pull request:

```bash
npm run lint
npm run test:all
```

New import formats need malicious fixtures. New fusion classifications need duplicate, complement, conflict, and venue-variant tests. New deployment targets need an atomic-failure and rollback test.
