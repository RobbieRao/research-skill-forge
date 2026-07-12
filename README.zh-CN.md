# Research Skill Forge

[English](README.md) · 简体中文

[![CI](https://github.com/RobbieRao/research-skill-forge/actions/workflows/ci.yml/badge.svg)](https://github.com/RobbieRao/research-skill-forge/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE)

Research Skill Forge 是一个本地优先的科研 Agent Skill 供应链和个人 Skill 编译器。

它解决的问题不是“再收集一批 Skill”，而是：持续跟踪许多上游仓库，把重复、互补、冲突和场景特定的能力拆成可判断的提案，最后只把经过审批、验证、Git 提交的内容编译进稳定的个人 Skills。

```text
GitHub / URL / ZIP / 本地目录
              ↓
       隔离导入与规范解析
              ↓
    能力分类、重复与冲突检测
              ↓
       带来源的逐条融合提案
              ↓
        人工审批争议与许可
              ↓
      Git worktree 编译与验证
              ↓
  部署到 .agents / Codex / Claude
```

## 已实现

- 导入 GitHub 仓库、子目录、本地目录、ZIP 和 `.skill` 包。
- 索引多 Skill 大仓库，不执行上游 hook、脚本、安装命令或 submodule。
- 展示来源介绍、commit、许可证、能力、风险、文件规模和版本快照。
- 将内容拆为触发条件、流程、约束、reference、script、asset 等能力单元。
- 生成 `duplicate`、`complement`、`replacement`、`conflict`、`venue-variant`、`unsafe/outdated` 提案。
- 在三栏融合实验室中查看上游原文、判断理由和目标 patch。
- 在隔离 Git worktree 中应用已批准提案，验证后提交；失败不部署。
- 原子部署到 `~/.agents/skills`、`~/.codex/skills` 和 `~/.claude/skills`。
- 用 Git commit 回滚，并保留规则级 provenance。
- macOS 后台服务每日检查上游；核心引擎保持跨平台。

## 快速开始

需要 Node.js 22.13+ 和 Git。

```bash
git clone https://github.com/RobbieRao/research-skill-forge.git
cd research-skill-forge
npm install
npm run dev
```

打开 [http://127.0.0.1:5173](http://127.0.0.1:5173)。

macOS 可用一键安装生产版和本地后台服务：

```bash
./scripts/install-macos.sh
```

完成后打开 [http://127.0.0.1:4777](http://127.0.0.1:4777)。安装过程不会上传你的仓库、论文或私人 Skills。

## 重要边界

- 日常 Agent 只使用“我的 Skills”，不会在每次调用时遍历整个 GitHub。
- 上游内容始终是不可信数据；系统只读取，不直接执行。
- AI 只能返回结构化分析，不能编辑正式个人 Skill。
- 未知或不兼容许可证会标记风险；公共导出默认阻断。
- SQLite 只保存索引、任务和决策；个人 Skills 的唯一真源是单独的 Git 仓库。

## 当前版本

`v0.1.0` 是可运行的本地 MVP。确定性导入、索引、提案、Git 编译事务、部署、回滚和安全边界均已实现并有测试。Codex/Claude 辅助融合是可选能力；社区目录、账号和云同步不在首版范围内。

合成示例位于 [`examples/personal-skills/research-evidence-auditor`](examples/personal-skills/research-evidence-auditor)，不包含作者的私人 Skill 内容。

## 开源与许可

应用代码使用 Apache-2.0。导入的上游 Skill 继续保留原许可证和 provenance；把内容融合进自己的 Skill 前，请确认许可证和公开发布范围。
