import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, ArrowRight, Beaker, BookOpen, Bot, Boxes, Check,
  CheckCircle2, ChevronRight, CircleDot, Clock3, Code2, Database, Download,
  ExternalLink, FileCode2, GitBranch, Globe2, Home,
  Languages, Library, LoaderCircle, Menu, PackageCheck, Plus, RefreshCcw,
  RotateCcw, Search, Settings, ShieldAlert, Sparkles, Upload, X, XCircle,
} from "lucide-react";
import type {
  DashboardData, ForgeSettings, FusionProposal, Job,
  PersonalSkill, SkillRecord, Source, SourceDetail,
} from "@shared/types";
import { api, post, put } from "./api";
import { useLanguage } from "./i18n";

const NAV = [
  { to: "/", key: "dashboard", icon: Home, exact: true },
  { to: "/sources", key: "upstreams", icon: Library },
  { to: "/fusion", key: "fusion", icon: Beaker },
  { to: "/skills", key: "personal", icon: PackageCheck },
  { to: "/updates", key: "updates", icon: RefreshCcw },
  { to: "/settings", key: "settings", icon: Settings },
];

export function App() {
  const { t, language, setLanguage } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><GitBranch size={18} /></div>
          <div>
            <strong>Research Skill Forge</strong>
            <span>Personal Skill compiler</span>
          </div>
          <button className="mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        <nav>
          {NAV.map(({ to, key, icon: Icon, exact }) => (
            <NavLink key={to} to={to} end={exact} onClick={() => setMobileOpen(false)}>
              <Icon size={18} /><span>{t(key)}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-principle">
          <ShieldAlert size={18} />
          <div>
            <strong>Upstream is untrusted</strong>
            <span>先分析、再审批、后编译</span>
          </div>
        </div>
        <div className="sidebar-footer">
          <span className="live-dot" /> Local daemon
          <button onClick={() => setLanguage(language === "zh" ? "en" : "zh")}>
            <Languages size={16} /> {language === "zh" ? "EN" : "中文"}
          </button>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
          <div className="crumb"><CircleDot size={14} /> Stable personal Skills only</div>
          <div className="topbar-actions">
            <Link className="quiet-button" to="/updates"><Clock3 size={16} /> Daily sync</Link>
            <Link className="primary small" to="/sources"><Plus size={16} /> {t("importSkill")}</Link>
          </div>
        </header>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/sources" element={<SourcesPage />} />
          <Route path="/sources/:id" element={<SourceDetailPage />} />
          <Route path="/fusion" element={<FusionPage />} />
          <Route path="/skills" element={<PersonalSkillsPage />} />
          <Route path="/updates" element={<UpdatesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>
    </div>
  );
}

function DashboardPage() {
  const { t } = useLanguage();
  const client = useQueryClient();
  const dashboard = useQuery({ queryKey: ["dashboard"], queryFn: () => api<DashboardData>("/api/dashboard"), refetchInterval: 5000 });
  const sync = useMutation({
    mutationFn: () => post<{ jobId: string }>("/api/sources/sync-all"),
    onSuccess: () => client.invalidateQueries(),
  });
  if (dashboard.isLoading) return <LoadingPage label="正在读取本地 Skill 状态…" />;
  if (dashboard.error || !dashboard.data) return <ErrorState error={dashboard.error} />;
  const data = dashboard.data;
  return (
    <Page>
      <section className="hero">
        <div className="eyebrow"><Sparkles size={15} /> PERSONAL SKILL SUPPLY CHAIN</div>
        <h1>把整个科研 Skill 生态，<br /><em>编译成你自己的方法。</em></h1>
        <p>上游持续更新；系统只提交经过来源追踪、人工审批和验证的个人 Skill。</p>
        <div className="hero-actions">
          <button className="primary" onClick={() => sync.mutate()} disabled={sync.isPending}>
            {sync.isPending ? <LoaderCircle className="spin" size={17} /> : <RefreshCcw size={17} />} {t("syncAll")}
          </button>
          <Link className="secondary" to="/sources"><Upload size={17} /> {t("importSkill")}</Link>
          <Link className="text-button" to="/fusion">{t("resolve")} <ArrowRight size={16} /></Link>
        </div>
      </section>

      <section className="metric-grid">
        <Metric label="上游库" value={data.sourceCount} detail={`${data.changedSourceCount} 个需要注意`} tone={data.changedSourceCount ? "amber" : "green"} icon={<Library />} />
        <Metric label="我的 Skills" value={data.personalSkillCount} detail={`${data.healthySkillCount} 个健康`} tone="green" icon={<PackageCheck />} />
        <Metric label="待审批提案" value={data.pendingProposalCount} detail="不会自动写入正式版本" tone={data.pendingProposalCount ? "violet" : "neutral"} icon={<Beaker />} />
        <Metric label="许可证风险" value={data.licenseRiskCount} detail="私人可覆盖，公共默认排除" tone={data.licenseRiskCount ? "red" : "neutral"} icon={<ShieldAlert />} />
      </section>

      <div className="dashboard-grid">
        <Panel title="上游新鲜度" subtitle={data.lastSyncAt ? `最近检查 ${formatTime(data.lastSyncAt)}` : "等待首次检查"} action={<Link to="/sources">查看全部 <ChevronRight size={14} /></Link>}>
          <div className="source-list compact">
            {data.recentSources.map((source) => <SourceRow key={source.id} source={source} />)}
            {!data.recentSources.length && <Empty label="正在建立上游索引" />}
          </div>
        </Panel>
        <Panel title="决策收件箱" subtitle="高置信项可批量处理；争议项逐条判断" action={<Link to="/fusion">进入实验室 <ChevronRight size={14} /></Link>}>
          <div className="proposal-list compact">
            {data.recentProposals.map((proposal) => <ProposalMini key={proposal.id} proposal={proposal} />)}
            {!data.recentProposals.length && <Empty label="尚无融合提案" />}
          </div>
        </Panel>
      </div>

      <Panel title="编译流水线" subtitle="日常 Agent 只读取最后一次通过验证的个人版本">
        <div className="pipeline">
          {[
            { number: "01", title: "Discover", detail: "GitHub / URL / ZIP / Local", Icon: Globe2 },
            { number: "02", title: "Inspect", detail: "规范、能力、许可、安全", Icon: Search },
            { number: "03", title: "Propose", detail: "重复、互补、冲突、变体", Icon: Beaker },
            { number: "04", title: "Decide", detail: "人工批准争议与风险", Icon: CheckCircle2 },
            { number: "05", title: "Compile", detail: "隔离分支、测试、提交", Icon: GitBranch },
            { number: "06", title: "Deploy", detail: ".agents / Codex / Claude", Icon: PackageCheck },
          ].map(({ number, title, detail, Icon }, index) => (
            <div className="pipeline-step" key={title}>
              <span>{number}</span><Icon size={20} /><strong>{title}</strong><small>{detail}</small>
              {index < 5 && <ArrowRight className="pipeline-arrow" size={15} />}
            </div>
          ))}
        </div>
      </Panel>
    </Page>
  );
}

function SourcesPage() {
  const client = useQueryClient();
  const [query, setQuery] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [discover, setDiscover] = useState("");
  const sources = useQuery({ queryKey: ["sources"], queryFn: () => api<Source[]>("/api/sources") });
  const discovery = useQuery({
    queryKey: ["discover", discover],
    queryFn: () => api<Array<{ name: string; url: string; description: string; stars: number; updatedAt: string; verifiedSkillMatch: boolean }>>(`/api/discover?q=${encodeURIComponent(discover)}`),
    enabled: discover.length > 2,
  });
  const filtered = (sources.data || []).filter((source) => `${source.name} ${source.description}`.toLowerCase().includes(query.toLowerCase()));
  return (
    <Page>
      <PageHeader eyebrow="UPSTREAM LIBRARY" title="上游库" description="每个来源都有版本、能力、许可证、风险和已吸收内容，而不只是一个链接。">
        <button className="primary" onClick={() => setImportOpen(true)}><Plus size={17} /> 导入上游</button>
      </PageHeader>
      <div className="toolbar">
        <label className="search-box"><Search size={17} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索已导入仓库…" /></label>
        <span className="toolbar-count">{filtered.length} sources</span>
      </div>
      <div className="source-card-grid">
        {filtered.map((source) => <SourceCard key={source.id} source={source} />)}
      </div>
      <Panel title="发现新的科研 Skills" subtitle="有 GitHub 登录时验证 filename:SKILL.md；否则提供仓库级候选。">
        <label className="search-box wide"><Code2 size={17} /><input value={discover} onChange={(e) => setDiscover(e.target.value)} placeholder="例如 academic writing、CHI、scientific figure…" /></label>
        {discovery.isFetching && <div className="inline-loading"><LoaderCircle className="spin" size={17} /> 正在搜索 GitHub…</div>}
        <div className="discovery-grid">
          {(discovery.data || []).map((item) => (
            <article className="discovery-card" key={item.url}>
              <div><Code2 size={18} /><strong>{item.name}</strong></div>
              <p>{item.description || "No repository description"}</p>
              <footer><span>★ {item.stars}</span>{item.verifiedSkillMatch && <Badge tone="green">SKILL.md</Badge>}
                <button onClick={() => { setImportOpen(true); setDiscover(item.url); }}>导入 <Download size={14} /></button>
              </footer>
            </article>
          ))}
        </div>
      </Panel>
      {importOpen && (
        <ImportDialog initial={discover.startsWith("http") ? discover : ""} onClose={() => setImportOpen(false)} onDone={() => {
          setImportOpen(false); client.invalidateQueries({ queryKey: ["sources"] }); client.invalidateQueries({ queryKey: ["dashboard"] });
        }} />
      )}
    </Page>
  );
}

function SourceDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [selected, setSelected] = useState<string[]>([]);
  const [skillSearch, setSkillSearch] = useState("");
  const detail = useQuery({ queryKey: ["source", id], queryFn: () => api<SourceDetail>(`/api/sources/${id}`) });
  const sync = useMutation({
    mutationFn: () => post(`/api/sources/${id}/sync`, { applyUpdates: true }),
    onSuccess: () => client.invalidateQueries(),
  });
  const analyze = useMutation({
    mutationFn: () => post<FusionProposal[]>("/api/analyze", { sourceSkillIds: selected, provider: "deterministic" }),
    onSuccess: () => { client.invalidateQueries({ queryKey: ["proposals"] }); navigate("/fusion"); },
  });
  if (detail.isLoading) return <LoadingPage label="读取上游结构…" />;
  if (!detail.data) return <ErrorState error={detail.error} />;
  const { source, skills, changedFiles, snapshots } = detail.data;
  const filtered = skills.filter((skill) => `${skill.name} ${skill.description}`.toLowerCase().includes(skillSearch.toLowerCase()));
  return (
    <Page>
      <div className="source-hero">
        <div>
          <Link className="back-link" to="/sources">← 上游库</Link>
          <div className="source-title-line"><Code2 size={24} /><h1>{source.name}</h1><StatusBadge status={source.status} /></div>
          <p>{source.description}</p>
          <div className="meta-row">
            <span><GitBranch size={14} /> {source.currentCommit || "local"}</span>
            <span><FileCode2 size={14} /> {source.skillCount} Skills</span>
            <span><Database size={14} /> {formatBytes(source.sizeBytes)}</span>
            <Badge tone={source.licenseRisk ? "red" : "green"}>{source.license}</Badge>
          </div>
        </div>
        <div className="source-hero-actions">
          {source.remoteUrl && <a className="secondary" href={normalizeRemote(source.remoteUrl)} target="_blank" rel="noreferrer">GitHub <ExternalLink size={15} /></a>}
          <button className="primary" onClick={() => sync.mutate()} disabled={sync.isPending}><RefreshCcw className={sync.isPending ? "spin" : ""} size={16} /> 更新</button>
        </div>
      </div>
      <div className="two-col-summary">
        <Panel title="擅长">
          <ul className="check-list">{source.strengths.map((item) => <li key={item}><Check size={15} />{item}</li>)}</ul>
        </Panel>
        <Panel title="风险与边界">
          <ul className="risk-list">{source.risks.map((item) => <li key={item}><AlertTriangle size={15} />{item}</li>)}</ul>
        </Panel>
      </div>
      {changedFiles.length > 0 && <Panel title="最近变更" subtitle={`${changedFiles.length} files`}>
        <div className="changed-files">{changedFiles.slice(0, 20).map((file) => <div key={`${file.status}-${file.path}`}><Badge>{file.status}</Badge><code>{file.path}</code></div>)}</div>
      </Panel>}
      <Panel title="版本时间线" subtitle="本机观察到的索引快照">
        <div className="changed-files">
          {snapshots.map((snapshot) => (
            <div key={snapshot.id}><Badge tone="green">{snapshot.commit.slice(0, 12)}</Badge><code>{snapshot.fileCount} Skills · {formatTime(snapshot.createdAt)}</code></div>
          ))}
          {!snapshots.length && <Empty label="下次索引后建立首个快照" />}
        </div>
      </Panel>
      <Panel title="检测到的 Skills" subtitle="选择值得与个人技能比较的上游单元">
        <div className="toolbar">
          <label className="search-box"><Search size={16} /><input value={skillSearch} onChange={(e) => setSkillSearch(e.target.value)} placeholder="按名称、description 搜索…" /></label>
          <button className="primary small" disabled={!selected.length || analyze.isPending} onClick={() => analyze.mutate()}>
            <Sparkles size={15} /> 分析所选 ({selected.length})
          </button>
        </div>
        <div className="skill-table">
          <div className="skill-table-head"><span /><span>Skill</span><span>能力</span><span>规模</span></div>
          {filtered.slice(0, 500).map((skill) => (
            <label className="skill-table-row" key={skill.id}>
              <input type="checkbox" checked={selected.includes(skill.id)} onChange={(e) => setSelected((current) => e.target.checked ? [...current, skill.id] : current.filter((id) => id !== skill.id))} />
              <div><strong>{skill.name}</strong><small>{skill.description.slice(0, 180) || skill.path}</small></div>
              <div className="chip-row">{skill.capabilities.slice(0, 3).map((capability) => <Badge key={capability}>{capability}</Badge>)}</div>
              <span className="mono">{skill.lineCount} lines</span>
            </label>
          ))}
        </div>
      </Panel>
    </Page>
  );
}

function FusionPage() {
  const client = useQueryClient();
  const [selectedId, setSelectedId] = useState("");
  const [filter, setFilter] = useState("pending");
  const [editedPatch, setEditedPatch] = useState("");
  const proposals = useQuery({
    queryKey: ["proposals", filter],
    queryFn: () => api<FusionProposal[]>(`/api/proposals${filter === "all" ? "" : `?status=${filter}`}`),
  });
  const list = proposals.data || [];
  const selected = list.find((item) => item.id === selectedId) || list[0];
  useEffect(() => { if (selected) setEditedPatch(selected.patchPreview); }, [selected?.id]);
  const content = useQuery({
    queryKey: ["skill-content", selected?.sourceSkillId],
    queryFn: () => api<{ skill: SkillRecord; content: string }>(`/api/skills/${selected!.sourceSkillId}/content`),
    enabled: Boolean(selected),
  });
  const decision = useMutation({
    mutationFn: ({ action }: { action: "approved" | "rejected" | "deferred" }) =>
      post(`/api/proposals/${selected!.id}/decision`, { action, editedPatch }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["proposals"] }),
  });
  const apply = useMutation({
    mutationFn: () => post(`/api/proposals/${selected!.id}/apply`, { deployTargets: ["agents", "codex", "claude"] }),
    onSuccess: () => client.invalidateQueries(),
  });
  return (
    <Page wide>
      <PageHeader eyebrow="FUSION LAB" title="融合实验室" description="逐条比较来源、能力关系和目标预览；批准不等于盲目拼接。">
        <select className="select" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="pending">待审批</option><option value="approved">已批准</option>
          <option value="applied">已应用</option><option value="failed">失败</option><option value="all">全部</option>
        </select>
      </PageHeader>
      {!selected ? <EmptyLarge icon={<Beaker />} title="还没有融合提案" detail="从上游库选择 Skill，先运行确定性分析或本机 AI 分析。" action={<Link className="primary" to="/sources">选择上游 Skill</Link>} /> : (
        <>
          <div className="fusion-summary">
            <div><KindBadge kind={selected.kind} /><strong>{selected.title}</strong><span>{Math.round(selected.confidence * 100)}% confidence</span></div>
            <div><Badge tone={selected.licenseRisk ? "red" : "green"}>{selected.license}</Badge><code>{selected.evidence}</code></div>
          </div>
          <div className="fusion-layout">
            <aside className="proposal-rail">
              <div className="rail-title">提案队列 <span>{list.length}</span></div>
              {list.map((proposal) => (
                <button className={proposal.id === selected.id ? "proposal-tab active" : "proposal-tab"} key={proposal.id} onClick={() => setSelectedId(proposal.id)}>
                  <KindBadge kind={proposal.kind} compact />
                  <strong>{proposal.title}</strong>
                  <small>{proposal.targetSkillSlug}</small>
                </button>
              ))}
            </aside>
            <section className="fusion-column source-column">
              <ColumnHeader step="01" title="上游证据" detail="只读、不执行" icon={<BookOpen size={17} />} />
              <div className="code-view">
                {content.isLoading ? <LoaderCircle className="spin" /> : <pre>{content.data?.content || selected.evidence}</pre>}
              </div>
            </section>
            <section className="fusion-column analysis-column">
              <ColumnHeader step="02" title="能力判断" detail="关系与理由" icon={<Sparkles size={17} />} />
              <div className="analysis-body">
                <KindBadge kind={selected.kind} />
                <h3>{selected.rationale}</h3>
                <div className="evidence-card"><strong>Provenance</strong><code>{selected.evidence}</code><span>commit {selected.sourceCommit || "local"}</span></div>
                <div><strong>验证计划</strong><ul>{selected.testPlan.map((test) => <li key={test}><CheckCircle2 size={14} />{test}</li>)}</ul></div>
                {selected.licenseRisk && <div className="license-warning"><ShieldAlert size={18} /><div><strong>License risk</strong><span>私人部署允许继续；公共导出默认排除。</span></div></div>}
              </div>
            </section>
            <section className="fusion-column target-column">
              <ColumnHeader step="03" title="个人 Skill 预览" detail={selected.targetSkillSlug} icon={<FileCode2 size={17} />} />
              <textarea className="patch-editor" value={editedPatch} onChange={(e) => setEditedPatch(e.target.value)} />
              <div className="target-footer"><span>写入 references/upstream-insights.md</span><Badge tone="green">SKILL.md 保持精简</Badge></div>
            </section>
          </div>
          <div className="decision-bar">
            <div><strong>人工决策门</strong><span>所有操作可追溯、可回滚。</span></div>
            <div>
              <button className="danger-quiet" onClick={() => decision.mutate({ action: "rejected" })}><XCircle size={16} />拒绝</button>
              <button className="secondary" onClick={() => decision.mutate({ action: "deferred" })}><Clock3 size={16} />稍后判断</button>
              {selected.status === "approved"
                ? <button className="primary" onClick={() => apply.mutate()} disabled={apply.isPending}><GitBranch size={16} />测试、提交并部署</button>
                : <button className="primary" onClick={() => decision.mutate({ action: "approved" })}><Check size={16} />批准融合</button>}
            </div>
          </div>
          {(decision.error || apply.error) && <InlineError error={decision.error || apply.error} />}
        </>
      )}
    </Page>
  );
}

function PersonalSkillsPage() {
  const client = useQueryClient();
  const skills = useQuery({ queryKey: ["personal-skills"], queryFn: () => api<PersonalSkill[]>("/api/personal-skills") });
  const history = useQuery({ queryKey: ["history"], queryFn: () => api<Array<{ commit: string; short: string; date: string; message: string }>>("/api/history") });
  const init = useMutation({ mutationFn: () => post("/api/personal-skills/init"), onSuccess: () => client.invalidateQueries() });
  const deploy = useMutation({
    mutationFn: ({ slug, target }: { slug: string; target: "agents" | "codex" | "claude" }) => post(`/api/personal-skills/${slug}/deploy`, { target }),
    onSuccess: () => client.invalidateQueries(),
  });
  const rollback = useMutation({
    mutationFn: (commit: string) => post("/api/rollback", { commit, deployTargets: ["agents", "codex", "claude"] }),
    onSuccess: () => client.invalidateQueries(),
  });
  const data = skills.data || [];
  return (
    <Page>
      <PageHeader eyebrow="CANONICAL OUTPUT" title="我的 Skills" description="唯一真源在个人 Git 仓库；Agent 只读取最后一次通过验证的编译版本。">
        <button className="primary" onClick={() => init.mutate()}><GitBranch size={16} />初始化 / 重新扫描</button>
      </PageHeader>
      {!data.length ? <EmptyLarge icon={<PackageCheck />} title="个人 Skill 仓库还是空的" detail="批准第一条融合提案后，系统会生成一个精简、带 provenance 的个人 Skill。" action={<Link className="primary" to="/fusion">前往融合实验室</Link>} /> : (
        <div className="personal-grid">
          {data.map((skill) => (
            <article className="personal-card" key={skill.id}>
              <header><div className="skill-glyph"><Bot size={20} /></div><div><h3>{skill.slug}</h3><span>{skill.versionCommit || "uncommitted"}</span></div><HealthBadge health={skill.health} /></header>
              <p>{skill.description}</p>
              <div className="chip-row">{skill.capabilities.map((cap) => <Badge key={cap}>{cap}</Badge>)}</div>
              <dl><div><dt>Upstream units</dt><dd>{skill.upstreamCount}</dd></div><div><dt>Deployed</dt><dd>{skill.deployedTargets.length}/3</dd></div></dl>
              <footer>
                {(["agents", "codex", "claude"] as const).map((target) => (
                  <button key={target} className={skill.deployedTargets.includes(target) ? "deployed" : ""} onClick={() => deploy.mutate({ slug: skill.slug, target })}>
                    {skill.deployedTargets.includes(target) ? <Check size={13} /> : <Upload size={13} />}{target}
                  </button>
                ))}
              </footer>
            </article>
          ))}
        </div>
      )}
      <Panel title="版本历史" subtitle="回滚使用 git revert，保留完整审计链">
        <div className="history-list">
          {(history.data || []).map((item, index) => (
            <div key={item.commit}><GitBranch size={16} /><code>{item.short}</code><div><strong>{item.message}</strong><span>{item.date}</span></div>
              {index > 0 && <button onClick={() => rollback.mutate(item.commit)}><RotateCcw size={14} />回滚此提交</button>}
            </div>
          ))}
        </div>
      </Panel>
    </Page>
  );
}

function UpdatesPage() {
  const client = useQueryClient();
  const sources = useQuery({ queryKey: ["sources"], queryFn: () => api<Source[]>("/api/sources"), refetchInterval: 5000 });
  const jobs = useQuery({ queryKey: ["jobs"], queryFn: () => api<Job[]>("/api/jobs"), refetchInterval: 2000 });
  const sync = useMutation({ mutationFn: () => post("/api/sources/sync-all"), onSuccess: () => client.invalidateQueries() });
  return (
    <Page>
      <PageHeader eyebrow="UPDATE CENTER" title="更新中心" description="每天增量 fetch；只重新索引变化的 Skill，不让一次大仓更新触发全量 AI 分析。">
        <button className="primary" onClick={() => sync.mutate()}><RefreshCcw size={16} />立即检查全部</button>
      </PageHeader>
      <div className="update-grid">
        <Panel title="上游状态" subtitle={`${sources.data?.length || 0} subscribed repositories`}>
          <div className="source-list">{(sources.data || []).map((source) => <SourceRow source={source} key={source.id} />)}</div>
        </Panel>
        <Panel title="任务队列" subtitle="失败可重试，重启后仍保留记录">
          <div className="job-list">{(jobs.data || []).map((job) => <JobRow key={job.id} job={job} />)}</div>
        </Panel>
      </div>
      <Panel title="新鲜度策略">
        <div className="freshness-grid">
          <div><Clock3 /><strong>每日 09:00</strong><span>后台检查全部订阅来源</span></div>
          <div><FileCode2 /><strong>Content hash</strong><span>未变化的 Skill 不重复分析</span></div>
          <div><AlertTriangle /><strong>Volatile overlay</strong><span>会议规则、API、工具版本显示额外警告</span></div>
          <div><ShieldAlert /><strong>No live injection</strong><span>Agent 运行时不临时加载 GitHub 内容</span></div>
        </div>
      </Panel>
    </Page>
  );
}

function SettingsPage() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["settings"], queryFn: () => api<ForgeSettings & { databasePath: string }>("/api/settings") });
  const [form, setForm] = useState<Partial<ForgeSettings>>({});
  useEffect(() => { if (query.data) setForm(query.data); }, [query.data]);
  const save = useMutation({ mutationFn: () => put("/api/settings", form), onSuccess: () => client.invalidateQueries() });
  if (!query.data) return <LoadingPage label="读取本地配置…" />;
  return (
    <Page>
      <PageHeader eyebrow="LOCAL CONTROL PLANE" title="设置" description="所有路径和模型调用都留在本机；产品不托管密钥或私人研究内容。">
        <button className="primary" onClick={() => save.mutate()}><Check size={16} />保存设置</button>
      </PageHeader>
      <div className="settings-layout">
        <Panel title="数据与仓库">
          <Field label="上游源码根目录"><input value={form.upstreamRoot || ""} onChange={(e) => setForm({ ...form, upstreamRoot: e.target.value })} /></Field>
          <Field label="我的 Skills Git 真源"><input value={form.personalSkillsRoot || ""} onChange={(e) => setForm({ ...form, personalSkillsRoot: e.target.value })} /></Field>
          <Field label="应用数据目录"><input disabled value={form.dataDir || ""} /></Field>
        </Panel>
        <Panel title="自动维护">
          <div className="setting-row"><div><strong>每日自动更新</strong><span>启动本地 daemon 后按计划 fetch 和增量扫描。</span></div><Toggle checked={Boolean(form.autoSync)} onChange={(value) => setForm({ ...form, autoSync: value })} /></div>
          <Field label="检查时间（0–23 时）"><input type="number" min="0" max="23" value={form.scheduleHour ?? 9} onChange={(e) => setForm({ ...form, scheduleHour: Number(e.target.value) })} /></Field>
          <Field label="默认分析代理"><select value={form.agentProvider || "codex"} onChange={(e) => setForm({ ...form, agentProvider: e.target.value as "codex" | "claude" })}><option value="codex">Codex CLI</option><option value="claude">Claude CLI</option></select></Field>
        </Panel>
        <Panel title="部署目标">
          {(["agents", "codex", "claude"] as const).map((target) => (
            <label className="check-setting" key={target}><input type="checkbox" checked={form.deploymentTargets?.includes(target) || false} onChange={(e) => setForm({
              ...form,
              deploymentTargets: e.target.checked ? [...(form.deploymentTargets || []), target] : (form.deploymentTargets || []).filter((item) => item !== target),
            })} /><div><strong>{target}</strong><span>{target === "agents" ? "~/.agents/skills — 开放标准" : `~/.${target}/skills — 兼容适配`}</span></div></label>
          ))}
        </Panel>
        <Panel title="安全边界">
          <ul className="security-list">
            <li><CheckCircle2 />上游 hooks、脚本和安装命令永不自动执行。</li>
            <li><CheckCircle2 />Codex 分析使用 ephemeral、read-only、structured output。</li>
            <li><CheckCircle2 />融合在隔离 worktree 中编译，验证失败不提交。</li>
            <li><CheckCircle2 />license-risk 可私人覆盖，公共导出默认阻断。</li>
          </ul>
        </Panel>
      </div>
      {save.error && <InlineError error={save.error} />}
    </Page>
  );
}

function ImportDialog({ initial, onClose, onDone }: { initial: string; onClose: () => void; onDone: () => void }) {
  const [value, setValue] = useState(initial);
  const [subpath, setSubpath] = useState("");
  const importMutation = useMutation({
    mutationFn: () => post("/api/sources/import", { value, subpath: subpath || undefined }),
    onSuccess: onDone,
  });
  return <div className="dialog-backdrop" onMouseDown={onClose}><div className="dialog" onMouseDown={(e) => e.stopPropagation()}>
    <header><div><span className="eyebrow">SAFE IMPORT</span><h2>导入上游 Skill</h2></div><button onClick={onClose}><X /></button></header>
    <p>接受 GitHub URL、仓库子目录、本地目录、`.zip` 和 `.skill`。导入期间不会执行任何上游代码。</p>
    <form onSubmit={(e) => { e.preventDefault(); importMutation.mutate(); }}>
      <Field label="来源"><input autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://github.com/owner/repo 或本地路径" /></Field>
      <Field label="可选子目录"><input value={subpath} onChange={(e) => setSubpath(e.target.value)} placeholder="skills/academic-writing" /></Field>
      <div className="import-safety"><ShieldAlert /><div><strong>Quarantine rules</strong><span>禁用 Git hooks、拒绝 symlink 和路径穿越、限制解包体积与文件数。</span></div></div>
      {importMutation.error && <InlineError error={importMutation.error} />}
      <footer><button type="button" className="secondary" onClick={onClose}>取消</button><button className="primary" disabled={!value || importMutation.isPending}>{importMutation.isPending ? <LoaderCircle className="spin" /> : <Download />}导入并扫描</button></footer>
    </form>
  </div></div>;
}

function Page({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return <div className={wide ? "page page-wide" : "page"}>{children}</div>;
}
function PageHeader({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children?: ReactNode }) {
  return <header className="page-header"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div><div className="page-header-actions">{children}</div></header>;
}
function Panel({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode }) {
  return <section className="panel"><header><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action && <div className="panel-action">{action}</div>}</header>{children}</section>;
}
function Metric({ label, value, detail, tone, icon }: { label: string; value: number; detail: string; tone: string; icon: ReactNode }) {
  return <article className={`metric metric-${tone}`}><div className="metric-icon">{icon}</div><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}
function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "green" | "red" | "amber" | "violet" }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
function StatusBadge({ status }: { status: Source["status"] }) {
  const map = { current: ["green", "已是最新"], changed: ["amber", "有更新"], scanning: ["violet", "扫描中"], error: ["red", "需要处理"], unavailable: ["red", "不可用"] } as const;
  const [tone, label] = map[status];
  return <Badge tone={tone}>{label}</Badge>;
}
function HealthBadge({ health }: { health: PersonalSkill["health"] }) {
  return <Badge tone={health === "healthy" ? "green" : health === "warning" ? "amber" : "red"}>{health}</Badge>;
}
function KindBadge({ kind, compact = false }: { kind: FusionProposal["kind"]; compact?: boolean }) {
  const tones: Record<FusionProposal["kind"], "neutral" | "green" | "red" | "amber" | "violet"> = {
    duplicate: "neutral", complement: "green", replacement: "violet", conflict: "red",
    "venue-variant": "amber", "unsafe-outdated": "red",
  };
  return <Badge tone={tones[kind]}>{compact ? kind.replace("venue-", "v-") : kind}</Badge>;
}
function SourceRow({ source }: { source: Source }) {
  return <Link className="source-row" to={`/sources/${source.id}`}><div className="repo-icon"><Code2 size={17} /></div><div><strong>{source.name}</strong><span>{source.skillCount} Skills · {source.license}</span></div><StatusBadge status={source.status} /><ChevronRight size={15} /></Link>;
}
function SourceCard({ source }: { source: Source }) {
  return <Link className="source-card" to={`/sources/${source.id}`}>
    <header><div className="repo-icon"><Code2 size={18} /></div><StatusBadge status={source.status} /></header>
    <h3>{source.name}</h3><p>{source.description}</p>
    <div className="chip-row">{source.strengths.slice(0, 2).map((item) => <Badge key={item}>{item}</Badge>)}</div>
    <footer><span><FileCode2 size={14} />{source.skillCount}</span><span><Database size={14} />{formatBytes(source.sizeBytes)}</span><span className={source.licenseRisk ? "risk-text" : ""}>{source.license}</span><ChevronRight size={15} /></footer>
  </Link>;
}
function ProposalMini({ proposal }: { proposal: FusionProposal }) {
  return <Link className="proposal-mini" to="/fusion"><KindBadge kind={proposal.kind} compact /><div><strong>{proposal.title}</strong><span>{proposal.targetSkillSlug} · {Math.round(proposal.confidence * 100)}%</span></div>{proposal.licenseRisk && <ShieldAlert className="risk-text" size={15} />}</Link>;
}
function JobRow({ job }: { job: Job }) {
  return <div className="job-row">{job.status === "running" ? <LoaderCircle className="spin" /> : job.status === "success" ? <CheckCircle2 className="green-text" /> : job.status === "failed" ? <XCircle className="red-text" /> : <Clock3 />}
    <div><strong>{job.type}</strong><span>{job.message}</span><div className="progress"><i style={{ width: `${job.progress}%` }} /></div></div><small>{formatTime(job.updatedAt)}</small></div>;
}
function ColumnHeader({ step, title, detail, icon }: { step: string; title: string; detail: string; icon: ReactNode }) {
  return <header className="column-header"><span>{step}</span>{icon}<div><strong>{title}</strong><small>{detail}</small></div></header>;
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}
function Toggle({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  return <button className={`toggle ${checked ? "on" : ""}`} onClick={() => onChange(!checked)}><i /></button>;
}
function LoadingPage({ label }: { label: string }) { return <div className="loading-page"><LoaderCircle className="spin" /><span>{label}</span></div>; }
function ErrorState({ error }: { error: unknown }) { return <Page><EmptyLarge icon={<XCircle />} title="无法读取本地数据" detail={error instanceof Error ? error.message : "Unknown error"} /></Page>; }
function InlineError({ error }: { error: unknown }) { return <div className="inline-error"><XCircle />{error instanceof Error ? error.message : String(error)}</div>; }
function Empty({ label }: { label: string }) { return <div className="empty"><Boxes size={20} />{label}</div>; }
function EmptyLarge({ icon, title, detail, action }: { icon: ReactNode; title: string; detail: string; action?: ReactNode }) {
  return <div className="empty-large"><div>{icon}</div><h2>{title}</h2><p>{detail}</p>{action}</div>;
}

function formatBytes(bytes: number) {
  if (!bytes) return "—";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index > 1 ? 1 : 0)} ${units[index]}`;
}
function formatTime(value: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}
function normalizeRemote(url: string) {
  if (url.startsWith("git@github.com:")) return `https://github.com/${url.slice("git@github.com:".length).replace(/\.git$/, "")}`;
  return url.replace(/\.git$/, "");
}
