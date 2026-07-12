import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type SqlValue = string | number | bigint | null | Uint8Array;

export class ForgeDatabase {
  readonly db: DatabaseSync;
  supportsFts5 = false;

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode = WAL");
    this.db.exec("PRAGMA foreign_keys = ON");
    this.migrate();
  }

  private migrate() {
    const statements = [
      `CREATE TABLE IF NOT EXISTS sources (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, location TEXT NOT NULL,
        subpath TEXT NOT NULL DEFAULT '', remote_url TEXT NOT NULL DEFAULT '',
        default_branch TEXT NOT NULL DEFAULT 'main', current_commit TEXT NOT NULL DEFAULT '',
        remote_commit TEXT NOT NULL DEFAULT '', license TEXT NOT NULL DEFAULT 'Unknown',
        license_risk INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'current',
        description TEXT NOT NULL DEFAULT '', strengths_json TEXT NOT NULL DEFAULT '[]',
        risks_json TEXT NOT NULL DEFAULT '[]', skill_count INTEGER NOT NULL DEFAULT 0,
        size_bytes INTEGER NOT NULL DEFAULT 0, last_checked_at TEXT NOT NULL DEFAULT '',
        last_analyzed_at TEXT NOT NULL DEFAULT '', changed_files_json TEXT NOT NULL DEFAULT '[]'
      )`,
      `CREATE TABLE IF NOT EXISTS snapshots (
        id TEXT PRIMARY KEY, source_id TEXT NOT NULL, commit_sha TEXT NOT NULL,
        created_at TEXT NOT NULL, file_manifest_json TEXT NOT NULL DEFAULT '[]',
        FOREIGN KEY(source_id) REFERENCES sources(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS skills (
        id TEXT PRIMARY KEY, source_id TEXT NOT NULL, path TEXT NOT NULL,
        name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT 'other',
        capabilities_json TEXT NOT NULL DEFAULT '[]', hash TEXT NOT NULL,
        line_count INTEGER NOT NULL DEFAULT 0, license TEXT NOT NULL DEFAULT 'Unknown',
        UNIQUE(source_id, path), FOREIGN KEY(source_id) REFERENCES sources(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS rule_atoms (
        id TEXT PRIMARY KEY, skill_id TEXT NOT NULL, kind TEXT NOT NULL, heading TEXT NOT NULL DEFAULT '',
        content TEXT NOT NULL, hash TEXT NOT NULL, capabilities_json TEXT NOT NULL DEFAULT '[]',
        source_path TEXT NOT NULL, start_line INTEGER NOT NULL DEFAULT 1,
        FOREIGN KEY(skill_id) REFERENCES skills(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS personal_skills (
        id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, path TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '', capabilities_json TEXT NOT NULL DEFAULT '[]',
        health TEXT NOT NULL DEFAULT 'healthy', version_commit TEXT NOT NULL DEFAULT '',
        deployed_targets_json TEXT NOT NULL DEFAULT '[]', upstream_count INTEGER NOT NULL DEFAULT 0,
        last_compiled_at TEXT NOT NULL DEFAULT ''
      )`,
      `CREATE TABLE IF NOT EXISTS fusion_proposals (
        id TEXT PRIMARY KEY, source_id TEXT NOT NULL, source_skill_id TEXT NOT NULL,
        target_skill_slug TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
        title TEXT NOT NULL, rationale TEXT NOT NULL, evidence TEXT NOT NULL,
        patch_preview TEXT NOT NULL, confidence REAL NOT NULL DEFAULT 0,
        license TEXT NOT NULL DEFAULT 'Unknown', license_risk INTEGER NOT NULL DEFAULT 0,
        test_plan_json TEXT NOT NULL DEFAULT '[]', source_commit TEXT NOT NULL DEFAULT '',
        source_path TEXT NOT NULL DEFAULT '', atom_ids_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS decisions (
        id TEXT PRIMARY KEY, proposal_id TEXT NOT NULL, action TEXT NOT NULL,
        rationale TEXT NOT NULL DEFAULT '', edited_patch TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL, FOREIGN KEY(proposal_id) REFERENCES fusion_proposals(id)
      )`,
      `CREATE TABLE IF NOT EXISTS evaluations (
        id TEXT PRIMARY KEY, proposal_id TEXT NOT NULL, type TEXT NOT NULL,
        status TEXT NOT NULL, details_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS deployments (
        id TEXT PRIMARY KEY, skill_slug TEXT NOT NULL, target TEXT NOT NULL,
        destination TEXT NOT NULL, version_commit TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL, backup_path TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY, type TEXT NOT NULL, status TEXT NOT NULL,
        progress INTEGER NOT NULL DEFAULT 0, message TEXT NOT NULL DEFAULT '',
        error TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY, value_json TEXT NOT NULL
      )`,
      "CREATE INDEX IF NOT EXISTS skills_source_idx ON skills(source_id)",
      "CREATE INDEX IF NOT EXISTS atoms_skill_idx ON rule_atoms(skill_id)",
      "CREATE INDEX IF NOT EXISTS proposals_status_idx ON fusion_proposals(status)",
      "CREATE INDEX IF NOT EXISTS deployments_skill_idx ON deployments(skill_slug)",
    ];
    for (const statement of statements) this.db.exec(statement);
    const searchTable = this.db.prepare("SELECT sql FROM sqlite_master WHERE name='skill_search'").get() as { sql?: string } | undefined;
    if (searchTable) {
      this.supportsFts5 = /VIRTUAL TABLE.*fts5/i.test(searchTable.sql || "");
    } else {
      try {
        this.db.exec(`CREATE VIRTUAL TABLE skill_search USING fts5(
          skill_id UNINDEXED, name, description, capabilities
        )`);
        this.supportsFts5 = true;
      } catch {
        this.db.exec(`CREATE TABLE skill_search (
          skill_id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL,
          capabilities TEXT NOT NULL
        )`);
        this.supportsFts5 = false;
      }
    }
  }

  run(sql: string, params: SqlValue[] = []) {
    return this.db.prepare(sql).run(...params);
  }

  get<T>(sql: string, params: SqlValue[] = []): T | undefined {
    return this.db.prepare(sql).get(...params) as T | undefined;
  }

  all<T>(sql: string, params: SqlValue[] = []): T[] {
    return this.db.prepare(sql).all(...params) as T[];
  }

  transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  close() {
    this.db.close();
  }
}
