import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { ForgeSettings } from "../shared/types.js";

const VAULT_AGENT_SKILLS =
  "/Users/robbiemac/Library/Mobile Documents/iCloud~md~obsidian/Documents/RobbieV/30 资源/方法库/Agent Skills";

export interface RuntimeConfig extends ForgeSettings {
  databasePath: string;
  sourcesCacheDir: string;
  worktreesDir: string;
  backupsDir: string;
  port: number;
  host: string;
}

function defaultSettings(dataDir: string): ForgeSettings {
  const vaultExists = existsSync(VAULT_AGENT_SKILLS);
  return {
    dataDir,
    upstreamRoot: vaultExists ? join(VAULT_AGENT_SKILLS, "10 上游源码") : join(dataDir, "sources"),
    personalSkillsRoot: vaultExists ? join(VAULT_AGENT_SKILLS, "30 我的 Skills") : join(dataDir, "my-skills"),
    scheduleHour: 9,
    autoSync: true,
    language: "auto",
    agentProvider: "codex",
    deploymentTargets: ["agents", "codex", "claude"],
    maxArchiveBytes: 500 * 1024 * 1024,
    maxArchiveFiles: 20_000,
  };
}

export function loadConfig(): RuntimeConfig {
  const dataDir = process.env.RSF_DATA_DIR || join(homedir(), ".research-skill-forge");
  mkdirSync(dataDir, { recursive: true });
  const configPath = join(dataDir, "config.json");
  let settings = defaultSettings(dataDir);
  if (existsSync(configPath)) {
    try {
      settings = { ...settings, ...JSON.parse(readFileSync(configPath, "utf8")) };
    } catch {
      // Keep safe defaults when a hand-edited config is malformed.
    }
  }
  for (const path of [
    settings.upstreamRoot,
    settings.personalSkillsRoot,
    join(dataDir, "sources"),
    join(dataDir, "worktrees"),
    join(dataDir, "backups"),
    join(dataDir, "tmp"),
  ]) {
    mkdirSync(path, { recursive: true });
  }
  return {
    ...settings,
    databasePath: join(dataDir, "forge.db"),
    sourcesCacheDir: join(dataDir, "sources"),
    worktreesDir: join(dataDir, "worktrees"),
    backupsDir: join(dataDir, "backups"),
    port: Number(process.env.RSF_PORT || 4777),
    host: "127.0.0.1",
  };
}

export function saveSettings(current: RuntimeConfig, update: Partial<ForgeSettings>): RuntimeConfig {
  const next = { ...current, ...update };
  const persisted: ForgeSettings = {
    dataDir: next.dataDir,
    upstreamRoot: next.upstreamRoot,
    personalSkillsRoot: next.personalSkillsRoot,
    scheduleHour: next.scheduleHour,
    autoSync: next.autoSync,
    language: next.language,
    agentProvider: next.agentProvider,
    deploymentTargets: next.deploymentTargets,
    maxArchiveBytes: next.maxArchiveBytes,
    maxArchiveFiles: next.maxArchiveFiles,
  };
  const configPath = join(current.dataDir, "config.json");
  mkdirSync(dirname(configPath), { recursive: true });
  writeFileSync(configPath, JSON.stringify(persisted, null, 2) + "\n", "utf8");
  return loadConfig();
}
