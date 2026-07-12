import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { pipeline } from "node:stream/promises";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import yauzl from "yauzl";
import type { Source, SourceKind } from "../shared/types.js";
import type { RuntimeConfig } from "./config.js";
import { ForgeDatabase } from "./db.js";
import { parseSkillFile } from "./skill-parser.js";
import { idFor, nowIso, runFile, safeJson, sha256 } from "./utils.js";

const SOURCE_NOTES: Record<string, { description: string; strengths: string[]; risks: string[] }> = {
  "nature-skills": {
    description: "覆盖阅读、写作、引用、统计、科研图、审稿与返修的综合科研 Skill 集合。",
    strengths: ["科研任务覆盖完整", "渐进加载结构", "引用与统计模块明确"],
    risks: ["通用触发词重叠", "部分规则偏 Nature 场景"],
  },
  "awesome-journal-skills": {
    description: "按期刊和会议组织的大型投稿规则与写作 overlay 数据库。",
    strengths: ["venue-specific", "覆盖期刊与会议广", "规则来源较明确"],
    risks: ["全量安装会触发冲突", "规则具有年份时效性"],
  },
  "academic-humanizer": {
    description: "面向论文、返修与 proposal 的证据约束学术表达编辑器。",
    strengths: ["claim-evidence 对齐", "保护数字和引用", "支持作者语气"],
    risks: ["含作者群体风格偏好"],
  },
  humanizer: {
    description: "识别并重写通用 AI 写作模式的文本编辑 Skill。",
    strengths: ["模式库广", "示例清楚", "支持 voice calibration"],
    risks: ["不宜直接用于严谨学术文本"],
  },
  "scipilot-figure-skill": {
    description: "从数据剖析和论点出发选择图型并生成投稿级数据图。",
    strengths: ["先判断后画图", "包含确定性脚本", "视觉 QA 完整"],
    risks: ["期刊规范会变化", "不负责框架图"],
  },
  "paper-framework-figure-studio-pro": {
    description: "以 S0–S5 人机流程生成论文框架图候选与视觉资产。",
    strengths: ["语义忠实", "候选共创", "视觉资产丰富"],
    risks: ["控制器过重", "默认终点是候选位图"],
  },
  "ai-research-skills": {
    description: "覆盖 AI/ML 训练、评测、RAG、Agent 和论文写作的工程 Skill 库。",
    strengths: ["技术覆盖广", "模块边界清楚"],
    risks: ["并非通用科研方法库", "部分内容依赖外部工具版本"],
  },
  "academic-research-skills-codex": {
    description: "Codex 原生的深度研究、写作、审稿、实验与端到端研究路由器。",
    strengths: ["human-in-the-loop", "证据治理", "阶段 artifact 明确"],
    risks: ["体系较重", "CC BY-NC 许可"],
  },
  "ccfa-skills": {
    description: "面向 CCF-A 研究选题、实验、写作、审稿、投稿和 rebuttal 的技能族。",
    strengths: ["故事线能力强", "任务边界清楚", "完整性审计"],
    risks: ["计算机会议导向", "资产体积较大"],
  },
};

export type SourceRow = {
  id: string; name: string; kind: SourceKind; location: string; subpath: string; remote_url: string;
  default_branch: string; current_commit: string; remote_commit: string; license: string;
  license_risk: number; status: Source["status"]; description: string; strengths_json: string;
  risks_json: string; skill_count: number; size_bytes: number; last_checked_at: string; last_analyzed_at: string;
  changed_files_json: string;
};

export function sourceFromRow(row: SourceRow): Source {
  return {
    id: row.id, name: row.name, kind: row.kind, location: row.location, subpath: row.subpath,
    remoteUrl: row.remote_url, defaultBranch: row.default_branch, currentCommit: row.current_commit,
    remoteCommit: row.remote_commit, license: row.license, licenseRisk: Boolean(row.license_risk),
    status: row.status, description: row.description, strengths: safeJson(row.strengths_json, []),
    risks: safeJson(row.risks_json, []), skillCount: row.skill_count, sizeBytes: row.size_bytes,
    lastCheckedAt: row.last_checked_at, lastAnalyzedAt: row.last_analyzed_at,
  };
}

function inferLicense(root: string) {
  const file = readdirSync(root).find((name) => /^licen[sc]e(?:\.|$)/i.test(name));
  if (!file) return "Unknown";
  const text = readFileSync(join(root, file), "utf8").slice(0, 6000);
  if (/Apache License\s+Version 2/i.test(text)) return "Apache-2.0";
  if (/MIT No Attribution/i.test(text)) return "MIT-0";
  if (/MIT License/i.test(text)) return "MIT";
  if (/Attribution-NonCommercial 4\.0/i.test(text)) return "CC-BY-NC-4.0";
  if (/BSD 3-Clause/i.test(text)) return "BSD-3-Clause";
  return "Custom/Unknown";
}

function hasLicenseRisk(license: string) {
  return license === "Unknown" || license === "Custom/Unknown" || /NC|GPL|AGPL/i.test(license);
}

function listLocalSkillFiles(root: string, maxFiles = 30_000) {
  const results: string[] = [];
  const walk = (dir: string) => {
    if (results.length >= maxFiles) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if ([".git", "node_modules", ".next", "dist", "build"].includes(entry.name)) continue;
      const absolute = join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) walk(absolute);
      else if (entry.name === "SKILL.md") results.push(relative(root, absolute));
      if (results.length >= maxFiles) break;
    }
  };
  walk(root);
  return results;
}

async function listSkillFiles(root: string) {
  if (existsSync(join(root, ".git"))) {
    try {
      const { stdout } = await runFile("git", ["-c", "core.hooksPath=/dev/null", "ls-files"], { cwd: root });
      return stdout.split("\n").filter((path) => path === "SKILL.md" || path.endsWith("/SKILL.md"));
    } catch {
      return listLocalSkillFiles(root);
    }
  }
  return listLocalSkillFiles(root);
}

async function gitValue(root: string, args: string[]) {
  if (!existsSync(join(root, ".git"))) return "";
  try {
    return (await runFile("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd: root })).stdout;
  } catch {
    return "";
  }
}

async function directorySize(root: string) {
  try {
    const { stdout } = await runFile("du", ["-sk", root], { timeout: 30_000 });
    return Number(stdout.split(/\s+/)[0]) * 1024;
  } catch {
    return 0;
  }
}

export class SourceService {
  constructor(private db: ForgeDatabase, private config: RuntimeConfig) {}

  list() {
    return this.db.all<SourceRow>("SELECT * FROM sources ORDER BY name").map(sourceFromRow);
  }

  get(id: string) {
    const row = this.db.get<SourceRow>("SELECT * FROM sources WHERE id = ?", [id]);
    return row ? sourceFromRow(row) : undefined;
  }

  async seedExisting() {
    if (!existsSync(this.config.upstreamRoot)) return [];
    const directories = readdirSync(this.config.upstreamRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map((entry) => join(this.config.upstreamRoot, entry.name));
    const seeded: Source[] = [];
    for (const location of directories) {
      const extracted = join(dirname(dirname(location)), "20 已解包候选", basename(location));
      const subpath = basename(location) === "paper-framework-figure-studio-pro" && existsSync(extracted) ? extracted : "";
      const id = idFor(realpathSync(location), subpath);
      const kind: SourceKind = existsSync(join(location, ".git")) ? "git" : "local";
      this.db.run("DELETE FROM sources WHERE location=? AND id<>?", [realpathSync(location), id]);
      const existing = this.get(id);
      if (existing && existing.kind !== kind) this.db.run("UPDATE sources SET kind=? WHERE id=?", [kind, id]);
      const hasSnapshot = Boolean(this.db.get<{ id: string }>("SELECT id FROM snapshots WHERE source_id=? LIMIT 1", [id]));
      if (!existing || existing.skillCount === 0 || !hasSnapshot) seeded.push(await this.scan(location, kind, subpath));
    }
    return seeded;
  }

  async scan(location: string, kind: SourceKind = "local", subpath = "") {
    const resolved = realpathSync(resolve(location));
    const scanRoot = subpath ? (isAbsolute(subpath) ? subpath : join(resolved, subpath)) : resolved;
    if (!existsSync(scanRoot) || !statSync(scanRoot).isDirectory()) throw new Error("Source directory does not exist");
    const sourceId = idFor(resolved, subpath);
    const name = basename(resolved);
    const note = SOURCE_NOTES[name] || {
      description: `Imported Agent Skill source: ${name}`,
      strengths: ["等待分析"],
      risks: ["尚未完成人工评测"],
    };
    const scanLicense = inferLicense(scanRoot);
    const license = scanLicense === "Unknown" && scanRoot !== resolved ? inferLicense(resolved) : scanLicense;
    const [files, remoteUrl, currentCommit, branch, sizeBytes] = await Promise.all([
      listSkillFiles(scanRoot),
      gitValue(resolved, ["config", "--get", "remote.origin.url"]),
      gitValue(resolved, ["rev-parse", "--short=12", "HEAD"]),
      gitValue(resolved, ["branch", "--show-current"]),
      directorySize(resolved),
    ]);
    const timestamp = nowIso();
    this.db.transaction(() => {
      const manifest: Array<{ path: string; hash: string }> = [];
      this.db.run(
        `INSERT INTO sources (
          id,name,kind,location,subpath,remote_url,default_branch,current_commit,remote_commit,
          license,license_risk,status,description,strengths_json,risks_json,skill_count,size_bytes,
          last_checked_at,last_analyzed_at,changed_files_json
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
          name=excluded.name, kind=excluded.kind, location=excluded.location, subpath=excluded.subpath,
          remote_url=excluded.remote_url, default_branch=excluded.default_branch,
          current_commit=excluded.current_commit, license=excluded.license,
          license_risk=excluded.license_risk, status=excluded.status, description=excluded.description,
          strengths_json=excluded.strengths_json, risks_json=excluded.risks_json,
          skill_count=excluded.skill_count, size_bytes=excluded.size_bytes,
          last_checked_at=excluded.last_checked_at, last_analyzed_at=excluded.last_analyzed_at`,
        [
          sourceId, name, kind, resolved, subpath, remoteUrl, branch || "main", currentCommit, currentCommit,
          license, hasLicenseRisk(license) ? 1 : 0, "current", note.description,
          JSON.stringify(note.strengths), JSON.stringify(note.risks), files.length, sizeBytes,
          timestamp, timestamp, "[]",
        ],
      );
      this.db.run("DELETE FROM skill_search WHERE skill_id IN (SELECT id FROM skills WHERE source_id = ?)", [sourceId]);
      this.db.run("DELETE FROM skills WHERE source_id = ?", [sourceId]);
      for (const relativePath of files) {
        try {
          const parsed = parseSkillFile(sourceId, scanRoot, relativePath, license);
          const r = parsed.record;
          manifest.push({ path: r.path, hash: r.hash });
          this.db.run(
            `INSERT INTO skills (id,source_id,path,name,description,category,capabilities_json,hash,line_count,license)
             VALUES (?,?,?,?,?,?,?,?,?,?)`,
            [r.id, r.sourceId, r.path, r.name, r.description, r.category, JSON.stringify(r.capabilities), r.hash, r.lineCount, r.license],
          );
          this.db.run("INSERT INTO skill_search (skill_id,name,description,capabilities) VALUES (?,?,?,?)", [
            r.id, r.name, r.description, r.capabilities.join(" "),
          ]);
        } catch {
          // One malformed Skill must not prevent the rest of a large source from indexing.
        }
      }
      this.db.run(
        `INSERT OR IGNORE INTO snapshots (id,source_id,commit_sha,created_at,file_manifest_json)
         VALUES (?,?,?,?,?)`,
        [idFor(sourceId, currentCommit || timestamp), sourceId, currentCommit || "local", timestamp, JSON.stringify(manifest)],
      );
    });
    return this.get(sourceId)!;
  }

  async import(input: { value: string; subpath?: string }) {
    const value = input.value.trim();
    if (!value) throw new Error("Import source is required");
    if (/^https?:\/\/github\.com\//i.test(value) || /^git@github\.com:/i.test(value)) {
      const parsed = parseGitHubUrl(value);
      const destination = join(this.config.sourcesCacheDir, `${parsed.owner}-${parsed.repo}-${sha256(value).slice(0, 8)}`);
      if (!existsSync(destination)) {
        const temporary = `${destination}.tmp-${process.pid}-${Date.now()}`;
        try {
          await runFile(
            "git",
            ["-c", "core.hooksPath=/dev/null", "clone", "--depth", "1", "--no-recurse-submodules", parsed.cloneUrl, temporary],
            { timeout: 300_000, env: { GIT_TERMINAL_PROMPT: "0" } },
          );
          renameSync(temporary, destination);
        } catch (error) {
          rmSync(temporary, { recursive: true, force: true });
          throw error;
        }
      }
      return this.scan(destination, "github", input.subpath || parsed.subpath);
    }
    const resolved = resolve(value.replace(/^~/, process.env.HOME || ""));
    if (!existsSync(resolved)) throw new Error("Local path does not exist");
    if (statSync(resolved).isDirectory()) {
      return this.scan(resolved, existsSync(join(resolved, ".git")) ? "git" : "local", input.subpath);
    }
    if ([".zip", ".skill"].includes(extname(resolved).toLowerCase())) {
      const destination = join(this.config.sourcesCacheDir, `archive-${sha256(resolved + statSync(resolved).mtimeMs).slice(0, 12)}`);
      if (!existsSync(destination)) {
        const temporary = `${destination}.tmp-${process.pid}-${Date.now()}`;
        try {
          await extractArchiveSafely(resolved, temporary, this.config.maxArchiveBytes, this.config.maxArchiveFiles);
          renameSync(temporary, destination);
        } catch (error) {
          rmSync(temporary, { recursive: true, force: true });
          throw error;
        }
      }
      return this.scan(destination, extname(resolved).toLowerCase() === ".skill" ? "skill" : "zip", input.subpath);
    }
    throw new Error("Supported imports are GitHub URLs, directories, .zip, and .skill files");
  }

  async sync(id: string, applyUpdates = true) {
    const source = this.get(id);
    if (!source) throw new Error("Source not found");
    if (!existsSync(join(source.location, ".git"))) {
      return { source: await this.scan(source.location, source.kind, source.subpath), changedFiles: [] };
    }
    const before = await gitValue(source.location, ["rev-parse", "HEAD"]);
    await runFile("git", ["-c", "core.hooksPath=/dev/null", "fetch", "--prune", "--no-recurse-submodules", "origin"], {
      cwd: source.location, timeout: 300_000, env: { GIT_TERMINAL_PROMPT: "0" },
    });
    let upstream = await gitValue(source.location, ["rev-parse", "@{upstream}"]);
    if (!upstream) upstream = await gitValue(source.location, ["rev-parse", `origin/${source.defaultBranch}`]);
    const diff = upstream && before !== upstream
      ? (await runFile("git", ["diff", "--name-status", `${before}..${upstream}`], { cwd: source.location })).stdout
      : "";
    const changedFiles = diff.split("\n").filter(Boolean).map((line) => {
      const [status, ...parts] = line.split("\t");
      return { status, path: parts.join(" → ") };
    });
    if (applyUpdates && upstream && before !== upstream) {
      await runFile("git", ["-c", "core.hooksPath=/dev/null", "merge", "--ff-only", upstream], { cwd: source.location });
      await this.scan(source.location, source.kind, source.subpath);
    }
    this.db.run(
      "UPDATE sources SET remote_commit=?, status=?, changed_files_json=?, last_checked_at=? WHERE id=?",
      [upstream.slice(0, 12), changedFiles.length && !applyUpdates ? "changed" : "current", JSON.stringify(changedFiles), nowIso(), id],
    );
    return { source: this.get(id), changedFiles };
  }

  async syncAll(applyUpdates = true, onProgress?: (done: number, total: number, name: string) => void) {
    const sources = this.list();
    const results = [];
    for (let index = 0; index < sources.length; index++) {
      onProgress?.(index, sources.length, sources[index].name);
      try {
        results.push(await this.sync(sources[index].id, applyUpdates));
      } catch (error) {
        this.db.run("UPDATE sources SET status='error', last_checked_at=? WHERE id=?", [nowIso(), sources[index].id]);
        results.push({ source: this.get(sources[index].id), error: error instanceof Error ? error.message : String(error) });
      }
    }
    onProgress?.(sources.length, sources.length, "complete");
    return results;
  }
}

function parseGitHubUrl(value: string) {
  const normalizedUrl = value.startsWith("git@github.com:")
    ? `https://github.com/${value.slice("git@github.com:".length)}`
    : value;
  const url = new URL(normalizedUrl);
  const parts = url.pathname.replace(/^\//, "").replace(/\.git$/, "").split("/");
  if (parts.length < 2) throw new Error("Invalid GitHub URL");
  const [owner, repo] = parts;
  let subpath = "";
  const treeIndex = parts.indexOf("tree");
  if (treeIndex >= 0 && parts.length > treeIndex + 2) subpath = parts.slice(treeIndex + 2).join("/");
  return { owner, repo, subpath, cloneUrl: `https://github.com/${owner}/${repo}.git` };
}

export function validateArchiveEntryPath(rawName: string) {
  if (!rawName || rawName.includes("\0")) throw new Error("Archive contains an unsafe path");
  const raw = rawName.replace(/\\/g, "/");
  if (raw.startsWith("/") || /^[a-zA-Z]:\//.test(raw)) throw new Error("Archive contains an unsafe path");
  const parts = raw.split("/").filter((part) => part && part !== ".");
  if (parts.some((part) => part === "..")) throw new Error("Archive contains an unsafe path");
  const clean = parts.join("/");
  if (!clean && !raw.endsWith("/")) throw new Error("Archive contains an unsafe path");
  return clean;
}

async function extractArchiveSafely(archive: string, destination: string, maxBytes: number, maxFiles: number) {
  mkdirSync(destination, { recursive: true });
  const zip = await new Promise<yauzl.ZipFile>((resolveZip, reject) => {
    yauzl.open(archive, { lazyEntries: true }, (error, file) =>
      error || !file ? reject(error || new Error("Invalid archive")) : resolveZip(file),
    );
  });
  let files = 0;
  let bytes = 0;
  await new Promise<void>((resolveArchive, reject) => {
    zip.on("error", reject);
    zip.on("end", resolveArchive);
    zip.on("entry", (entry) => {
      files += 1;
      bytes += entry.uncompressedSize;
      if (files > maxFiles || bytes > maxBytes) {
        zip.close();
        reject(new Error("Archive exceeds configured safety limits"));
        return;
      }
      let clean = "";
      try {
        clean = validateArchiveEntryPath(entry.fileName);
      } catch (error) {
        zip.close();
        reject(error);
        return;
      }
      const unixMode = (entry.externalFileAttributes >>> 16) & 0xffff;
      if ((unixMode & 0o170000) === 0o120000) {
        zip.close();
        reject(new Error("Archive symlinks are not allowed"));
        return;
      }
      const output = resolve(destination, clean);
      if (!output.startsWith(resolve(destination) + sep) && output !== resolve(destination)) {
        zip.close();
        reject(new Error("Archive path escapes destination"));
        return;
      }
      if (/\/$/.test(entry.fileName)) {
        mkdirSync(output, { recursive: true });
        zip.readEntry();
        return;
      }
      mkdirSync(dirname(output), { recursive: true });
      zip.openReadStream(entry, async (error, stream) => {
        if (error || !stream) {
          reject(error || new Error("Cannot read archive entry"));
          return;
        }
        try {
          await pipeline(stream, createWriteStream(output, { mode: 0o644 }));
          zip.readEntry();
        } catch (streamError) {
          reject(streamError);
        }
      });
    });
    zip.readEntry();
  });
}
