#!/usr/bin/env node
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "../server/config.js";
import { ForgeDatabase } from "../server/db.js";
import { SourceService } from "../server/source-service.js";
import { AnalyzerService } from "../server/analyzer.js";
import { PersonalSkillService } from "../server/personal-service.js";

const [command = "help", ...args] = process.argv.slice(2);

if (command === "start") {
  await import("../server/index.js");
  process.exitCode = 0;
} else {
  const config = loadConfig();
  const db = new ForgeDatabase(config.databasePath);
  const sources = new SourceService(db, config);
  const analyzer = new AnalyzerService(db, config);
  const personal = new PersonalSkillService(db, config);

  try {
    switch (command) {
      case "init": {
        await personal.ensureRepository();
        const seeded = await sources.seedExisting();
        await personal.scan();
        print({ ok: true, seededSources: seeded.length, personalSkillsRoot: config.personalSkillsRoot });
        break;
      }
      case "seed": {
        const seeded = await sources.seedExisting();
        await personal.scan();
        print({ ok: true, seededSources: seeded.length, totalSources: sources.list().length });
        break;
      }
      case "import": {
        if (!args[0]) fail("Usage: rsforge import <github-url|directory|zip|skill> [subpath]");
        print(await sources.import({ value: args[0], subpath: args[1] }));
        break;
      }
      case "sync": {
        print(args[0] && args[0] !== "--all" ? await sources.sync(args[0], true) : await sources.syncAll(true));
        break;
      }
      case "analyze": {
        if (!args[0]) fail("Usage: rsforge analyze <skill-id[,skill-id]> [target-slug] [deterministic|codex|claude]");
        print(await analyzer.analyze({
          sourceSkillIds: args[0].split(","),
          targetSkillSlug: args[1],
          provider: (args[2] as "deterministic" | "codex" | "claude") || "deterministic",
        }));
        break;
      }
      case "apply": {
        if (!args[0]) fail("Usage: rsforge apply <proposal-id> [agents,codex,claude]");
        analyzer.decide(args[0], "approved", "Approved from CLI");
        print(await personal.applyProposal(args[0], parseTargets(args[1])));
        break;
      }
      case "deploy": {
        if (!args[0]) fail("Usage: rsforge deploy <skill-slug> [agents|codex|claude]");
        print(await personal.deploy(args[0], (args[1] as "agents" | "codex" | "claude") || "agents"));
        break;
      }
      case "rollback": {
        if (!args[0]) fail("Usage: rsforge rollback <commit> [agents,codex,claude]");
        print(await personal.rollback(args[0], parseTargets(args[1])));
        break;
      }
      case "daemon": {
        if (args[0] !== "install") fail("Usage: rsforge daemon install");
        print(installLaunchAgent());
        break;
      }
      default:
        console.log(`Research Skill Forge

Commands:
  init                                      Initialize local data and personal Skill repo
  start                                     Start the local daemon and web API
  import <url|path|archive> [subpath]        Quarantine and index an upstream
  sync [source-id|--all]                    Fetch and incrementally rescan upstreams
  analyze <skill-ids> [target] [provider]   Create fusion proposals
  apply <proposal-id> [targets]             Approve, validate, commit, and deploy
  deploy <skill-slug> [target]              Atomically deploy one personal Skill
  rollback <commit> [targets]               Git-revert a compiled change and redeploy
  daemon install                            Install the macOS daily local daemon
`);
    }
  } finally {
    if (command !== "start") db.close();
  }
}

function parseTargets(value?: string) {
  const allowed = new Set(["agents", "codex", "claude"]);
  return (value || "").split(",").filter((item) => allowed.has(item)) as Array<"agents" | "codex" | "claude">;
}

function print(value: unknown) {
  console.log(JSON.stringify(value, null, 2));
}

function fail(message: string): never {
  throw new Error(message);
}

function installLaunchAgent() {
  if (process.platform !== "darwin") throw new Error("The automatic service installer currently supports macOS; run rsforge start manually elsewhere.");
  const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const launchAgents = join(homedir(), "Library", "LaunchAgents");
  mkdirSync(launchAgents, { recursive: true });
  const path = join(launchAgents, "io.research-skill-forge.daemon.plist");
  const logDir = join(homedir(), ".research-skill-forge", "logs");
  mkdirSync(logDir, { recursive: true });
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>io.research-skill-forge.daemon</string>
  <key>ProgramArguments</key><array>
    <string>${escapeXml(process.execPath)}</string>
    <string>${escapeXml(join(projectRoot, "node_modules", "tsx", "dist", "cli.mjs"))}</string>
    <string>server/index.ts</string>
  </array>
  <key>WorkingDirectory</key><string>${escapeXml(projectRoot)}</string>
  <key>EnvironmentVariables</key><dict>
    <key>NODE_ENV</key><string>production</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>${escapeXml(join(logDir, "daemon.log"))}</string>
  <key>StandardErrorPath</key><string>${escapeXml(join(logDir, "daemon.error.log"))}</string>
</dict></plist>
`;
  writeFileSync(path, plist, "utf8");
  return {
    installed: existsSync(path),
    path,
    next: `launchctl bootstrap gui/$(id -u) "${path}"`,
  };
}

function escapeXml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
