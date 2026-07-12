import test from "node:test";
import assert from "node:assert/strict";
import { validateArchiveEntryPath } from "../server/source-service.js";

test("accepts normal archive entries", () => {
  assert.equal(validateArchiveEntryPath("skills/reviewer/SKILL.md"), "skills/reviewer/SKILL.md");
  assert.equal(validateArchiveEntryPath("./skills/reviewer/"), "skills/reviewer");
  assert.equal(validateArchiveEntryPath("skills\\reviewer\\SKILL.md"), "skills/reviewer/SKILL.md");
});

test("rejects ZIP path traversal and absolute paths", () => {
  for (const unsafe of [
    "../outside",
    "skills/../../outside",
    "/etc/passwd",
    "C:/Windows/system.ini",
    "skills\\..\\outside",
    "unsafe\0name",
  ]) {
    assert.throws(() => validateArchiveEntryPath(unsafe), /unsafe path/);
  }
});
