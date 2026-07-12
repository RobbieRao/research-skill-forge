import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RuntimeConfig } from "../server/config.js";
import { ForgeDatabase } from "../server/db.js";
import { AnalyzerService } from "../server/analyzer.js";
import { PersonalSkillService } from "../server/personal-service.js";
import { SourceService } from "../server/source-service.js";
import { runFile } from "../server/utils.js";

function tempConfig(root: string): RuntimeConfig {
  const dataDir = join(root, "data");
  return {
    dataDir,
    upstreamRoot: join(root, "upstreams"),
    personalSkillsRoot: join(root, "personal"),
    databasePath: join(dataDir, "forge.db"),
    sourcesCacheDir: join(dataDir, "sources"),
    worktreesDir: join(dataDir, "worktrees"),
    backupsDir: join(dataDir, "backups"),
    scheduleHour: 9,
    autoSync: false,
    language: "en",
    agentProvider: "codex",
    deploymentTargets: [],
    maxArchiveBytes: 10_000_000,
    maxArchiveFiles: 100,
    port: 0,
    host: "127.0.0.1",
  };
}

test("approved proposal compiles, validates, commits, and remains traceable", async () => {
  const root = mkdtempSync(join(tmpdir(), "rsf-fusion-"));
  const config = tempConfig(root);
  mkdirSync(config.upstreamRoot, { recursive: true });
  mkdirSync(config.sourcesCacheDir, { recursive: true });
  mkdirSync(config.worktreesDir, { recursive: true });
  const upstream = join(config.upstreamRoot, "sample-research-skills");
  const skillDir = join(upstream, "academic-editor");
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(join(upstream, "LICENSE"), "MIT License\n");
  writeFileSync(join(skillDir, "SKILL.md"), `---
name: academic-editor
description: Revise research manuscripts while preserving evidence, citations, numbers, and author intent.
---

# Workflow

1. Map every central claim to its supporting evidence before editing prose.
2. Preserve all citations, measurements, uncertainty, and statistical qualifiers.
3. Never invent a source, result, quotation, or author intention.
`);

  await runFile("git", ["init", "-b", "main"], { cwd: upstream });
  await runFile("git", ["add", "."], { cwd: upstream });
  await runFile("git", [
    "-c", "user.name=Test Upstream", "-c", "user.email=test@localhost",
    "commit", "-m", "initial skill",
  ], { cwd: upstream });

  const db = new ForgeDatabase(config.databasePath);
  try {
    const sources = new SourceService(db, config);
    const analyzer = new AnalyzerService(db, config);
    const personal = new PersonalSkillService(db, config);
    const source = await sources.scan(upstream, "git");
    assert.equal(source.skillCount, 1);
    assert.equal(source.license, "MIT");

    const [skill] = analyzer.listSkills(source.id);
    db.supportsFts5 = false;
    assert.equal(analyzer.listSkills(source.id, "editor")[0]?.id, skill.id);
    const proposals = await analyzer.analyze({
      sourceSkillIds: [skill.id],
      targetSkillSlug: "curated-academic-editor",
      provider: "deterministic",
    });
    assert.ok(proposals.length >= 3);
    const repeated = await analyzer.analyze({
      sourceSkillIds: [skill.id],
      targetSkillSlug: "curated-academic-editor",
      provider: "deterministic",
    });
    assert.deepEqual(repeated.map((item) => item.id), proposals.map((item) => item.id));
    assert.equal(analyzer.listProposals().length, proposals.length);
    const proposal = proposals.find((item) => item.kind === "complement") || proposals[0];
    analyzer.decide(proposal.id, "approved", "Useful evidence-preservation rule");

    const result = await personal.applyProposal(proposal.id, []);
    assert.ok(result.commit.length >= 12);
    assert.equal(result.skill?.slug, "curated-academic-editor");
    const compiled = join(config.personalSkillsRoot, "curated-academic-editor", "SKILL.md");
    const provenance = join(config.personalSkillsRoot, ".skillforge", "provenance", "curated-academic-editor.json");
    assert.equal(existsSync(compiled), true);
    assert.equal(existsSync(provenance), true);
    assert.match(readFileSync(provenance, "utf8"), new RegExp(proposal.id));
    assert.equal(analyzer.getProposal(proposal.id)?.status, "applied");

    const evaluation = db.get<{ status: string }>(
      "SELECT status FROM evaluations WHERE proposal_id=? ORDER BY created_at DESC LIMIT 1",
      [proposal.id],
    );
    assert.equal(evaluation?.status, "passed");
    const history = await personal.history();
    assert.equal(history.length, 2);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});
