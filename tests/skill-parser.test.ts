import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  extractRuleAtoms,
  parseSkillFile,
  validateSkillContent,
} from "../server/skill-parser.js";
import { validateSkillDirectory } from "../server/personal-service.js";

test("validates Agent Skills frontmatter and directory naming", () => {
  const content = `---
name: evidence-auditor
description: Verify claims, citations, and statistical evidence in a research manuscript.
---

# Evidence auditor

1. Preserve every number and citation while checking the claim.
`;
  const result = validateSkillContent(content, "evidence-auditor");
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);

  const invalid = validateSkillContent("---\nname: Bad Name\n---\nBody", "bad-name");
  assert.equal(invalid.valid, false);
  assert.match(invalid.errors.join(" "), /description/);
  assert.match(invalid.errors.join(" "), /lowercase/);
});

test("parses a Skill into small provenance-ready rule atoms", () => {
  const root = mkdtempSync(join(tmpdir(), "rsf-parser-"));
  try {
    const skillDir = join(root, "paper-reviewer");
    mkdirSync(skillDir);
    writeFileSync(join(skillDir, "SKILL.md"), `---
name: paper-reviewer
description: Review a manuscript and connect each major claim to evidence.
---

# Workflow

1. Identify the paper's central claim before judging novelty.
2. Never invent a citation or experimental result.

## References

- Read references/checklist.md only when checking reporting completeness.
`);
    const parsed = parseSkillFile("source-1", root, "paper-reviewer/SKILL.md", "MIT");
    const atoms = extractRuleAtoms(parsed);
    assert.equal(parsed.record.name, "paper-reviewer");
    assert.equal(parsed.record.category, "review");
    assert.ok(atoms.length >= 4);
    assert.equal(atoms[0].kind, "trigger");
    assert.ok(atoms.some((atom) => atom.kind === "constraint"));
    assert.ok(atoms.every((atom) => atom.sourcePath === "paper-reviewer/SKILL.md"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the public example personal Skill remains deployable", () => {
  const example = resolve("examples/personal-skills/research-evidence-auditor");
  const result = validateSkillDirectory(example);
  assert.equal(result.valid, true, result.errors.join("; "));
});
