import Fastify from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { z } from "zod";
import type { DashboardData, ForgeSettings } from "../shared/types.js";
import { loadConfig, saveSettings } from "./config.js";
import { ForgeDatabase } from "./db.js";
import { SourceService, type SourceRow } from "./source-service.js";
import { AnalyzerService, proposalFromRow } from "./analyzer.js";
import { PersonalSkillService, deploymentFromRow } from "./personal-service.js";
import { JobService } from "./job-service.js";
import { discoverGitHubSkills } from "./github-discovery.js";
import { startScheduler } from "./scheduler.js";
import { nowIso, safeJson } from "./utils.js";

let config = loadConfig();
const db = new ForgeDatabase(config.databasePath);
let sources = new SourceService(db, config);
let analyzer = new AnalyzerService(db, config);
let personal = new PersonalSkillService(db, config);
const jobs = new JobService(db);
let stopScheduler = startScheduler(config, db, jobs, sources);

const app = Fastify({ logger: { level: process.env.NODE_ENV === "production" ? "info" : "warn" } });
const sessions = new Map<string, string>();

await app.register(cookie);
await app.register(cors, {
  origin: (origin, callback) => {
    let allowed = !origin;
    if (origin) {
      try {
        const url = new URL(origin);
        allowed = ["127.0.0.1", "localhost"].includes(url.hostname)
          && ["5173", String(config.port)].includes(url.port);
      } catch {
        allowed = false;
      }
    }
    callback(allowed ? null : new Error("Origin not allowed"), allowed);
  },
  credentials: true,
});

app.addHook("onRequest", async (request, reply) => {
  if (!request.url.startsWith("/api/") || request.method === "GET" || request.url === "/api/session") return;
  const sessionId = request.cookies.rsf_session;
  const csrf = request.headers["x-rsf-csrf"];
  if (!sessionId || typeof csrf !== "string" || sessions.get(sessionId) !== csrf) {
    return reply.code(403).send({ error: "Invalid local session token" });
  }
});

app.setErrorHandler((error, _request, reply) => {
  const appError = error as Error & { statusCode?: number };
  reply.code(appError.statusCode && appError.statusCode >= 400 ? appError.statusCode : 500).send({
    error: appError.message || "Unexpected error",
  });
});

app.get("/api/session", async (_request, reply) => {
  const sessionId = randomBytes(24).toString("hex");
  const csrf = randomBytes(24).toString("hex");
  sessions.set(sessionId, csrf);
  reply.setCookie("rsf_session", sessionId, {
    httpOnly: true, sameSite: "strict", path: "/", secure: false, maxAge: 24 * 60 * 60,
  });
  return { csrf };
});

app.get("/api/health", async () => ({
  ok: true, version: "0.1.0", time: nowIso(),
  agentProvider: config.agentProvider, sourceCount: sources.list().length,
}));

app.get("/api/dashboard", async (): Promise<DashboardData> => {
  const sourceList = sources.list();
  const proposalRows = db.all<Parameters<typeof proposalFromRow>[0]>("SELECT * FROM fusion_proposals ORDER BY created_at DESC LIMIT 8");
  const deploymentRows = db.all<Parameters<typeof deploymentFromRow>[0]>("SELECT * FROM deployments ORDER BY created_at DESC LIMIT 8");
  const counts = {
    personal: db.get<{ count: number }>("SELECT COUNT(*) count FROM personal_skills")?.count || 0,
    healthy: db.get<{ count: number }>("SELECT COUNT(*) count FROM personal_skills WHERE health='healthy'")?.count || 0,
    pending: db.get<{ count: number }>("SELECT COUNT(*) count FROM fusion_proposals WHERE status='pending'")?.count || 0,
    failed: db.get<{ count: number }>("SELECT COUNT(*) count FROM evaluations WHERE status='failed'")?.count || 0,
    license: db.get<{ count: number }>("SELECT COUNT(*) count FROM fusion_proposals WHERE license_risk=1 AND status IN ('pending','approved')")?.count || 0,
  };
  return {
    sourceCount: sourceList.length,
    changedSourceCount: sourceList.filter((source) => source.status === "changed" || source.status === "error").length,
    personalSkillCount: counts.personal,
    healthySkillCount: counts.healthy,
    pendingProposalCount: counts.pending,
    failedEvaluationCount: counts.failed,
    licenseRiskCount: counts.license,
    lastSyncAt: sourceList.map((source) => source.lastCheckedAt).filter(Boolean).sort().at(-1) || "",
    recentSources: sourceList.sort((a, b) => b.lastCheckedAt.localeCompare(a.lastCheckedAt)).slice(0, 6),
    recentProposals: proposalRows.map(proposalFromRow),
    recentDeployments: deploymentRows.map(deploymentFromRow),
    jobs: jobs.list(8),
  };
});

app.get("/api/sources", async () => sources.list());

app.get("/api/sources/:id", async (request, reply) => {
  const { id } = request.params as { id: string };
  const source = sources.get(id);
  if (!source) return reply.code(404).send({ error: "Source not found" });
  const row = db.get<SourceRow>("SELECT * FROM sources WHERE id=?", [id])!;
  const snapshots = db.all<{
    id: string; source_id: string; commit_sha: string; created_at: string; file_manifest_json: string;
  }>("SELECT * FROM snapshots WHERE source_id=? ORDER BY created_at DESC LIMIT 20", [id]).map((snapshot) => ({
    id: snapshot.id,
    sourceId: snapshot.source_id,
    commit: snapshot.commit_sha,
    createdAt: snapshot.created_at,
    fileCount: safeJson<Array<unknown>>(snapshot.file_manifest_json, []).length,
  }));
  return {
    source,
    skills: analyzer.listSkills(id, "", 500, 0),
    changedFiles: safeJson(row.changed_files_json, []),
    snapshots,
  };
});

app.get("/api/skills", async (request) => {
  const query = request.query as { sourceId?: string; q?: string; limit?: string; offset?: string };
  return analyzer.listSkills(query.sourceId, query.q || "", Math.min(Number(query.limit || 200), 1000), Number(query.offset || 0));
});

app.get("/api/skills/:id/content", async (request, reply) => {
  const { id } = request.params as { id: string };
  const skill = analyzer.getSkill(id);
  if (!skill) return reply.code(404).send({ error: "Skill not found" });
  const source = db.get<SourceRow>("SELECT * FROM sources WHERE id=?", [skill.sourceId]);
  if (!source) return reply.code(404).send({ error: "Source not found" });
  const root = source.subpath
    ? (source.subpath.startsWith("/") ? source.subpath : join(source.location, source.subpath))
    : source.location;
  const path = resolve(root, skill.path);
  if (!path.startsWith(resolve(root) + sep)) return reply.code(400).send({ error: "Unsafe Skill path" });
  return { skill, content: readFileSync(path, "utf8").slice(0, 120_000) };
});

app.post("/api/sources/import", async (request) => {
  const input = z.object({ value: z.string().min(1), subpath: z.string().optional() }).parse(request.body);
  return sources.import(input);
});

app.post("/api/sources/:id/sync", async (request) => {
  const { id } = request.params as { id: string };
  const body = z.object({ applyUpdates: z.boolean().default(true) }).parse(request.body || {});
  return sources.sync(id, body.applyUpdates);
});

app.post("/api/sources/sync-all", async () => {
  const id = jobs.run("sync-all", "Checking all upstream sources", async (progress) => {
    await sources.syncAll(true, (done, total, name) => {
      progress(Math.round((done / Math.max(total, 1)) * 100), `Syncing ${name}`);
    });
  });
  return { jobId: id };
});

app.get("/api/discover", async (request) => {
  const { q = "" } = request.query as { q?: string };
  return discoverGitHubSkills(q);
});

app.get("/api/proposals", async (request) => {
  const { status } = request.query as { status?: string };
  return analyzer.listProposals(status);
});

app.post("/api/analyze", async (request) => {
  const body = z.object({
    sourceSkillIds: z.array(z.string()).min(1).max(12),
    targetSkillSlug: z.string().optional(),
    provider: z.enum(["deterministic", "codex", "claude"]).default("deterministic"),
  }).parse(request.body);
  return analyzer.analyze(body);
});

app.post("/api/proposals/:id/decision", async (request) => {
  const { id } = request.params as { id: string };
  const body = z.object({
    action: z.enum(["approved", "rejected", "deferred"]),
    rationale: z.string().default(""),
    editedPatch: z.string().default(""),
  }).parse(request.body);
  return analyzer.decide(id, body.action, body.rationale, body.editedPatch);
});

app.post("/api/proposals/:id/apply", async (request) => {
  const { id } = request.params as { id: string };
  const body = z.object({
    deployTargets: z.array(z.enum(["agents", "codex", "claude"])).default([]),
  }).parse(request.body || {});
  return personal.applyProposal(id, body.deployTargets);
});

app.get("/api/personal-skills", async () => personal.list());
app.post("/api/personal-skills/init", async () => {
  await personal.ensureRepository();
  return personal.scan();
});
app.post("/api/personal-skills/:slug/deploy", async (request) => {
  const { slug } = request.params as { slug: string };
  const body = z.object({ target: z.enum(["agents", "codex", "claude"]) }).parse(request.body);
  return personal.deploy(slug, body.target);
});
app.get("/api/deployments", async () => personal.listDeployments());
app.get("/api/history", async () => personal.history());
app.post("/api/rollback", async (request) => {
  const body = z.object({
    commit: z.string().min(7),
    deployTargets: z.array(z.enum(["agents", "codex", "claude"])).default([]),
  }).parse(request.body);
  return personal.rollback(body.commit, body.deployTargets);
});

app.get("/api/jobs", async () => jobs.list());
app.get("/api/settings", async () => config);
app.put("/api/settings", async (request) => {
  const body = z.object({
    upstreamRoot: z.string().optional(),
    personalSkillsRoot: z.string().optional(),
    scheduleHour: z.number().int().min(0).max(23).optional(),
    autoSync: z.boolean().optional(),
    language: z.enum(["auto", "zh", "en"]).optional(),
    agentProvider: z.enum(["codex", "claude"]).optional(),
    deploymentTargets: z.array(z.enum(["agents", "codex", "claude"])).optional(),
    maxArchiveBytes: z.number().positive().optional(),
    maxArchiveFiles: z.number().int().positive().optional(),
  }).parse(request.body) as Partial<ForgeSettings>;
  config = saveSettings(config, body);
  stopScheduler();
  sources = new SourceService(db, config);
  analyzer = new AnalyzerService(db, config);
  personal = new PersonalSkillService(db, config);
  stopScheduler = startScheduler(config, db, jobs, sources);
  return config;
});

if (process.env.NODE_ENV === "production" && existsSync(join(process.cwd(), "dist"))) {
  await app.register(fastifyStatic, { root: join(process.cwd(), "dist"), prefix: "/" });
  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api/")) return reply.code(404).send({ error: "Not found" });
    return reply.sendFile("index.html");
  });
}

await app.listen({ host: config.host, port: config.port });

if (!sources.list().length) {
  jobs.run("seed", "Indexing existing upstream sources", async (progress) => {
    const seeded = await sources.seedExisting();
    progress(80, `Indexed ${seeded.length} sources`);
    await personal.scan();
    progress(100, "Ready");
  });
} else {
  await personal.scan();
}

const shutdown = async () => {
  stopScheduler();
  await app.close();
  db.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
