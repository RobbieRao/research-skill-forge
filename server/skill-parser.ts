import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import YAML from "yaml";
import type { RuleAtom, SkillRecord } from "../shared/types.js";
import { idFor, sha256, slugify } from "./utils.js";

const CATEGORY_RULES: Array<[string, RegExp]> = [
  ["literature", /literature|citation|reference|文献|引用|search|reader|meta-analysis/i],
  ["writing", /writing|writer|polish|humaniz|paper|manuscript|论文|写作|润色/i],
  ["review", /review|reviewer|rebuttal|response|审稿|返修|integrity|audit/i],
  ["statistics", /statistic|analysis|experiment|统计|实验|evaluation/i],
  ["data-figure", /plot|chart|data.figure|visual.composer|数据图|科研绘图/i],
  ["framework-figure", /framework.figure|diagram|schematic|architecture|框架图|机制图/i],
  ["venue", /submission|camera.ready|venue|conference|journal|投稿|chi-|nature-/i],
  ["pipeline", /pipeline|orchestrat|workflow|研究流程|总控/i],
  ["agent-engineering", /agent|rag|fine.tun|training|inference|mlops|model/i],
];

const CAPABILITY_TERMS: Array<[string, RegExp]> = [
  ["literature-discovery", /literature search|文献检索|academic search/i],
  ["citation-verification", /citation verification|reference verific|引用核验|参考文献/i],
  ["academic-writing", /academic writing|paper writing|论文写作|manuscript/i],
  ["voice-editing", /humaniz|polish|voice|润色|去ai/i],
  ["peer-review", /peer review|reviewer|审稿/i],
  ["rebuttal", /rebuttal|response to reviewer|返修|回复审稿/i],
  ["experiment-design", /experiment design|ablation|实验设计|消融/i],
  ["statistical-reporting", /statistic|p value|confidence interval|统计/i],
  ["data-visualization", /data visual|matplotlib|plot|chart|数据可视化/i],
  ["framework-diagram", /framework figure|architecture diagram|schematic|框架图/i],
  ["venue-compliance", /submission|camera-ready|format|投稿|会议规则/i],
  ["research-orchestration", /pipeline|orchestrat|end-to-end|研究流程/i],
  ["skill-maintenance", /skill.*(create|maintain|audit)|skill维护/i],
];

export interface ParsedSkill {
  record: SkillRecord;
  frontmatter: Record<string, unknown>;
  body: string;
  content: string;
}

export function parseFrontmatter(content: string) {
  const clean = content.replace(/^\uFEFF/, "");
  if (!clean.startsWith("---")) return { data: {}, body: clean };
  const end = clean.indexOf("\n---", 3);
  if (end < 0) return { data: {}, body: clean };
  const raw = clean.slice(4, end);
  try {
    return { data: (YAML.parse(raw) || {}) as Record<string, unknown>, body: clean.slice(end + 4).trim() };
  } catch {
    return { data: {}, body: clean.slice(end + 4).trim() };
  }
}

export function inferCategory(text: string) {
  const strongSignals: Array<[string, RegExp]> = [
    ["framework-figure", /framework[-_. ]figure|architecture[-_. ]diagram|框架图|机制图/i],
    ["data-figure", /data[-_. ]figure|scientific[-_. ]plot|chart[-_. ]maker|数据图/i],
    ["review", /\breviewer\b|peer[-_. ]review|rebuttal|response[-_. ]to[-_. ]reviewer|审稿|返修/i],
    ["literature", /literature[-_. ]search|citation[-_. ]verif|reference[-_. ]manager|文献检索|引用核验/i],
    ["writing", /humaniz|academic[-_. ]editor|paper[-_. ]writ|manuscript[-_. ]edit|论文写作|学术润色/i],
  ];
  for (const [category, pattern] of strongSignals) if (pattern.test(text)) return category;
  for (const [category, pattern] of CATEGORY_RULES) if (pattern.test(text)) return category;
  return "other";
}

export function inferCapabilities(text: string) {
  const found = CAPABILITY_TERMS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
  return found.length ? [...new Set(found)] : ["general-research"];
}

export function parseSkillFile(sourceId: string, sourceRoot: string, relativePath: string, sourceLicense: string): ParsedSkill {
  const absolutePath = join(sourceRoot, relativePath);
  const content = readFileSync(absolutePath, "utf8").slice(0, 2_000_000);
  const { data, body } = parseFrontmatter(content);
  const fallbackName = basename(dirname(absolutePath));
  const name = slugify(String(data.name || fallbackName));
  const description =
    typeof data.description === "string" ? data.description.trim() : String(data.description || "").trim();
  const searchable = `${name}\n${description}\n${relativePath}\n${body.slice(0, 6000)}`;
  const identityCategory = inferCategory(`${name}\n${relativePath}`);
  const record: SkillRecord = {
    id: idFor(sourceId, relativePath),
    sourceId,
    path: relativePath,
    name,
    description,
    category: identityCategory === "other" ? inferCategory(searchable) : identityCategory,
    capabilities: inferCapabilities(searchable),
    hash: sha256(content),
    lineCount: content.split(/\r?\n/).length,
    license: String(data.license || sourceLicense || "Unknown"),
  };
  return { record, frontmatter: data, body, content };
}

function atomKind(text: string, heading: string): RuleAtom["kind"] {
  const value = `${heading} ${text}`;
  if (/when to use|trigger|触发/i.test(value)) return "trigger";
  if (/must|never|do not|禁止|必须|不得/i.test(value)) return "constraint";
  if (/script|command|脚本|命令/i.test(value)) return "script";
  if (/asset|template|素材|模板/i.test(value)) return "asset";
  if (/reference|参考/i.test(value)) return "reference";
  if (/step|workflow|process|步骤|流程/i.test(value)) return "workflow";
  return "guidance";
}

export function extractRuleAtoms(parsed: ParsedSkill): RuleAtom[] {
  const lines = parsed.body.split(/\r?\n/);
  const atoms: RuleAtom[] = [];
  let heading = "";
  for (let index = 0; index < lines.length && atoms.length < 160; index++) {
    const line = lines[index].trim();
    if (/^#{1,4}\s+/.test(line)) {
      heading = line.replace(/^#{1,4}\s+/, "").trim();
      continue;
    }
    if (!line || line.startsWith("```") || line.length < 12) continue;
    const isRule = /^[-*]\s+/.test(line) || /^\d+[.)]\s+/.test(line) || /\b(must|never|always|do not)\b|必须|不得|始终/.test(line);
    if (!isRule) continue;
    const content = line.replace(/^[-*]\s+|^\d+[.)]\s+/, "").slice(0, 800);
    const hash = sha256(content.replace(/\s+/g, " ").toLowerCase());
    atoms.push({
      id: idFor(parsed.record.id, hash, String(index + 1)),
      skillId: parsed.record.id,
      kind: atomKind(content, heading),
      heading,
      content,
      hash,
      capabilities: inferCapabilities(`${heading} ${content}`),
      sourcePath: parsed.record.path,
      startLine: index + 1,
    });
  }
  if (parsed.record.description) {
    const content = parsed.record.description.slice(0, 1000);
    atoms.unshift({
      id: idFor(parsed.record.id, "description"),
      skillId: parsed.record.id,
      kind: "trigger",
      heading: "description",
      content,
      hash: sha256(content.replace(/\s+/g, " ").toLowerCase()),
      capabilities: parsed.record.capabilities,
      sourcePath: parsed.record.path,
      startLine: 1,
    });
  }
  return atoms;
}

export function validateSkillContent(content: string, expectedDirectory?: string) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const { data, body } = parseFrontmatter(content);
  const name = String(data.name || "");
  const description = String(data.description || "");
  if (!name) errors.push("Missing frontmatter name");
  if (!description) errors.push("Missing frontmatter description");
  if (name && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) errors.push("Skill name must use lowercase letters, digits, and hyphens");
  if (name.length > 64) errors.push("Skill name exceeds 64 characters");
  if (description.length > 1024) errors.push("Description exceeds 1024 characters");
  if (expectedDirectory && name !== expectedDirectory) errors.push("Skill name does not match its directory");
  const lines = body.split(/\r?\n/).length;
  if (lines > 500) warnings.push("SKILL.md body exceeds the recommended 500 lines");
  return { valid: errors.length === 0, errors, warnings, name, description, lines };
}
