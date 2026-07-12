export type SourceKind = "git" | "github" | "zip" | "skill" | "local";
export type SourceStatus = "current" | "changed" | "scanning" | "error" | "unavailable";
export type ProposalKind =
  | "duplicate"
  | "complement"
  | "replacement"
  | "conflict"
  | "venue-variant"
  | "unsafe-outdated";
export type ProposalStatus = "pending" | "approved" | "rejected" | "deferred" | "applied" | "failed";

export interface Source {
  id: string;
  name: string;
  kind: SourceKind;
  location: string;
  subpath: string;
  remoteUrl: string;
  defaultBranch: string;
  currentCommit: string;
  remoteCommit: string;
  license: string;
  licenseRisk: boolean;
  status: SourceStatus;
  description: string;
  strengths: string[];
  risks: string[];
  skillCount: number;
  sizeBytes: number;
  lastCheckedAt: string;
  lastAnalyzedAt: string;
}

export interface SkillRecord {
  id: string;
  sourceId: string;
  path: string;
  name: string;
  description: string;
  category: string;
  capabilities: string[];
  hash: string;
  lineCount: number;
  license: string;
}

export interface SourceSnapshot {
  id: string;
  sourceId: string;
  commit: string;
  createdAt: string;
  fileCount: number;
}

export interface RuleAtom {
  id: string;
  skillId: string;
  kind: "workflow" | "constraint" | "trigger" | "reference" | "script" | "asset" | "guidance";
  heading: string;
  content: string;
  hash: string;
  capabilities: string[];
  sourcePath: string;
  startLine: number;
}

export interface FusionProposal {
  id: string;
  sourceId: string;
  sourceSkillId: string;
  targetSkillSlug: string;
  kind: ProposalKind;
  status: ProposalStatus;
  title: string;
  rationale: string;
  evidence: string;
  patchPreview: string;
  confidence: number;
  license: string;
  licenseRisk: boolean;
  testPlan: string[];
  sourceCommit: string;
  sourcePath: string;
  createdAt: string;
  updatedAt: string;
}

export interface PersonalSkill {
  id: string;
  slug: string;
  name: string;
  path: string;
  description: string;
  capabilities: string[];
  health: "healthy" | "warning" | "invalid";
  versionCommit: string;
  deployedTargets: string[];
  upstreamCount: number;
  lastCompiledAt: string;
}

export interface Deployment {
  id: string;
  skillSlug: string;
  target: "agents" | "codex" | "claude";
  destination: string;
  versionCommit: string;
  status: "success" | "failed" | "rolled-back";
  backupPath: string;
  createdAt: string;
}

export interface Job {
  id: string;
  type: string;
  status: "queued" | "running" | "success" | "failed";
  progress: number;
  message: string;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardData {
  sourceCount: number;
  changedSourceCount: number;
  personalSkillCount: number;
  healthySkillCount: number;
  pendingProposalCount: number;
  failedEvaluationCount: number;
  licenseRiskCount: number;
  lastSyncAt: string;
  recentSources: Source[];
  recentProposals: FusionProposal[];
  recentDeployments: Deployment[];
  jobs: Job[];
}

export interface ForgeSettings {
  dataDir: string;
  upstreamRoot: string;
  personalSkillsRoot: string;
  scheduleHour: number;
  autoSync: boolean;
  language: "auto" | "zh" | "en";
  agentProvider: "codex" | "claude";
  deploymentTargets: Array<"agents" | "codex" | "claude">;
  maxArchiveBytes: number;
  maxArchiveFiles: number;
}

export interface SourceDetail {
  source: Source;
  skills: SkillRecord[];
  changedFiles: Array<{ status: string; path: string }>;
  snapshots: SourceSnapshot[];
}
