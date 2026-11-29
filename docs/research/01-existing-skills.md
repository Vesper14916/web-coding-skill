# 01 · 现有 Skill / 框架调研（截至 2026-11-29）

> 目标：为“Web Coding Skill”（先给网站项目分类 → 再按 frontend → backend → database 分阶段开发 → 全程在 GitHub 远程完成）找现成轮子。
>
> 方法：本会话网络受限。GitHub 仓库用 `git clone --depth 1` 拉到 scratchpad 后**逐个读了 SKILL.md 原文**；`gh api search/*` 用来查 star 数、license、发现候选；WebSearch 只用来查找线索。`agentskills.io`、`kiro.dev` 两个域名**不在本会话允许的网络里**（DNS 解析失败），对应内容改从 GitHub 镜像仓库读，或明确标为“未核实”。
>
> 标记：✅ = 已打开原文件核实；⚠️ = 仅见搜索结果或二手资料，未打开原文。

---

## 0. 一句话结论

- **没有任何现成 Skill 同时做到“项目类型路由 + 前端→后端→数据库分阶段 + 只在 GitHub 远程开发”这三件事。** 每一件单独都有不错的先例，可以拼起来用。
- 路由做得最好的是 `skillux-hub/web-builder`：按“主要用户流程”分 11 种网站类型，每种类型一个 reference 文件。但它绑定了商业模板市场，还要求登录和购买，只能借鉴它的**结构**。
- 分阶段做得最好的是 `damont/build`：10 个 phase 文件、每个 phase 结尾有 checklist、另有一张“决策表”。但它是**先做后端再做前端**，技术栈写死，而且没有 license。
- 远程 / GitHub 流程：`superpowers/finishing-a-development-branch`、官方 `commit-commands/commit-push-pr`、OpenAI 的 `yeet` / `gh-fix-ci` / `gh-address-comments` 都覆盖了 PR 和 CI 的片段。**但它们都默认有本地机器**（本地 merge、本地 dev server、`gh auth login`、浏览器登录）。没有一个是为“Claude Code on the web 云会话”写的。
- 领域知识可以直接复用：`frontend-design`（视觉）、`web-design-guidelines`（UI 审查）、`react-best-practices`（性能）、`supabase` + `supabase-postgres-best-practices`（数据库 / RLS）、`webapp-testing`（Playwright）。

---

## 1. Anthropic 官方

### 1.1 anthropics/skills ✅
- URL: https://github.com/anthropics/skills （★≈202k，仓库根目录没有 LICENSE，各 skill 目录里的 `LICENSE.txt` 都是 Apache-2.0）
- 包含 18 个以上的 skill。和本项目相关的如下：

| Skill | 实际内容（读原文所得） | 路由 | 分阶段 | 远程/GitHub | 结论 |
|---|---|---|---|---|---|
| **frontend-design**（71 行，仅 SKILL.md） | 让模型扮演“设计工作室的设计负责人”。要求先确定主题、受众和主要任务，并向用户确认。列出 5 类“AI 生成页面的典型特征”：奶油底色加陶土色强调、黑底加荧光绿、报纸式细线排版、SaaS 卡片套件、全大写 eyebrow 标签。要求**分两遍**：先写 token 计划（4–6 个 hex 色值、字体、ASCII 线框、设计原则）并对照 brief 自查是否落入默认套路，再写代码。质量底线是响应式、可见焦点、尊重 reduced-motion。还附有 UX 文案规则 | ✗ | 两遍法（plan → build → critique） | ✗ | **原样复用**：用作“创意 / 视觉型”分支的前端阶段，直接引用或用 `skills` 安装，不要复制改写 |
| **web-artifacts-builder**（73 行 + `scripts/init-artifact.sh`、`bundle-artifact.sh`、shadcn tar 包） | React 18 + Vite + Tailwind 3.4 + 40 多个 shadcn 组件，最后用 Parcel 和 html-inline 打包成**单个 HTML** 文件给 claude.ai artifact 用 | ✗ | 5 步 | ✗ | **忽略**：产物是 artifact，不是能部署的仓库。脚本化脚手架的写法可以参考 |
| **webapp-testing**（95 行 + `scripts/with_server.py` + 3 个 examples） | 用 Python Playwright 测本地 web app。给了一棵决策树：静态 HTML 和动态应用分开处理，判断 server 是否已在运行。`with_server.py` 可以同时拉起前端和后端再跑脚本。要点是先等 `networkidle` 再看 DOM。明确要求“脚本当黑盒用，先 `--help`，别读源码” | ✗ | ✗ | 隐含本地 | **改造**：思路适用于云容器（headless）。在本会话容器中观察到有 `google-chrome`，但没有装 Python `playwright` 包，需要在 setup script 里安装 |
| **skill-creator**（485 行 + `scripts/`、`agents/`、`eval-viewer/`） | 完整流程：意图访谈 → 写 SKILL.md → 写 `evals/evals.json` → 同一轮里并行跑 with-skill 和 baseline 子代理 → 打分、聚合、出可视化报告 → 迭代 → 优化 description。给出三层渐进披露（metadata 约 100 词；body 理想 <500 行；资源按需加载）。“多变体按 references/ 分文件”的示例正是 `cloud-deploy/references/{aws,gcp,azure}.md`。建议 description 写得“pushy”一点，以免触发不足 | ✗ | 迭代 | ✗ | **原样复用**：开发我们自己的 skill 时用它做 eval（本会话已作为 `anthropic-skills:skill-creator` 可用） |
| **mcp-builder**（252 行 + `reference/` 5 个文件 + `scripts/evaluation.py`） | 4 个 phase：调研规划 → 实现 → 审查测试 → 写 eval。按语言把 reference 拆成 `node_mcp_server.md` 和 `python_mcp_server.md` | ✗ | ✅ 4 phase | ✗ | **忽略内容，借鉴结构**：“按 phase 组织 + reference 按变体拆”的写法值得学 |

- `spec/agent-skills-spec.md` 现在只剩一行，指向 agentskills.io（见 1.3）。

### 1.2 anthropics/claude-plugins-official ✅
- URL: https://github.com/anthropics/claude-plugins-official （★≈48.6k，Apache-2.0）。`anthropics/claude-code` 仓库的 `plugins/README.md` 已写明官方插件迁到这里。
- **feature-dev**（命令 `commands/feature-dev.md` + 3 个 agent：code-explorer / code-architect / code-reviewer）：7 个 phase，依次是 Discovery → Codebase Exploration → Clarifying Questions → Architecture Design（给出多个方案和取舍）→ Implementation → Quality Review → Summary。它**针对单个 feature**，没有项目分类，也没有 GitHub 流程。→ **改造**：可以用它的 phase 骨架和“架构阶段给多方案”的做法。
- **frontend-design** 插件：内含的 SKILL.md 与 anthropics/skills 中的版本**完全一致**（`diff` 无输出）。
- **commit-commands/commit-push-pr**：用 `allowed-tools` 限制只能跑 `git checkout/add/commit/push` 和 `gh pr create`；用 `` !`git status` `` 注入上下文；要求“在 main 上就先开新分支 → 一次 commit → push → 开 PR”，全部在一条消息内完成。→ **改造**：可以借鉴“动态上下文注入 + allowed-tools 白名单”的写法。注意云会话里通常用 GitHub MCP 工具或已经配置好的 `gh`。
- **pr-review-toolkit**：6 个审查 agent（silent-failure-hunter、type-design-analyzer、pr-test-analyzer 等）。→ **原样复用**：可放在 PR 阶段调用。
- **plugin-dev/skill-development**：建议 SKILL.md body 写 **1,500–2,000 词，不超过 3,000 词**；单个 reference 可以 2,000–5,000 词以上；超过 10k 词的文件要在 SKILL.md 里给出 grep 模式；写作用祈使句，description 用第三人称。

### 1.3 Agent Skills 规范（agentskills/agentskills）✅
- URL: https://github.com/agentskills/agentskills （Apache-2.0，读的是 `docs/specification.mdx`）。agentskills.io 本身在本会话不可达。
- 关键约束原文：
  - `name`：1–64 字符，只能用小写字母、数字和 `-`，不能以 `-` 开头或结尾，不能出现 `--`，**必须与目录名一致**。
  - `description`：1–1024 字符，要同时写“做什么”和“何时用”，并包含触发关键词。
  - 可选字段：`license`；`compatibility`（≤500 字符，写环境要求，“大多数 skill 不需要”）；`metadata`（string→string 映射）；`allowed-tools`（实验性，空格分隔）。
  - 渐进披露：metadata 约 100 tokens；正文建议 **<5000 tokens**、**<500 行**；`scripts/`、`references/`、`assets/` 按需加载。
  - 文件引用用相对路径，并且“**只引用一层**，避免深层引用链”。
  - 校验工具：`skills-ref validate ./my-skill`。

---

## 2. 社区合集与方法论

### 2.1 obra/superpowers ✅
- URL: https://github.com/obra/superpowers （MIT，★≈329k），共 15 个 skill。
- **brainstorming**（316 行）：开头先问“你实际知道什么”；有现有项目时先看代码再提问；“要覆盖的范围”包括这是什么类型的东西、目标 / 非目标 / 反目标、先例、现状；给出 2–3 个方案并附推荐；用“Size the Work”区分小改动和项目；产出 `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md` 并 commit；对项目级设计派一个新 subagent 做“builder check”；可选 Visual Companion（给 mockup）。**它会判断“规模”，但不判断“类型”。**
- **writing-plans**（204 行）：计划存到 `docs/superpowers/plans/…`。固定表头包括 Goal / Architecture / Tech Stack / Spec / Global Constraints / Review Focus。先列 File Structure，再拆任务。每个任务是“一个测试周期 + 一个可被审查者否决的单元”。每一步只做一个动作：写失败测试 → 运行 → 实现 → 运行 → commit。
- **executing-plans / subagent-driven-development**：后者每个任务派一个新的 implementer 子代理，审查后进入 fix loop，最后做总审。
- **test-driven-development**、**verification-before-completion**（先跑验证命令再声称完成）、**systematic-debugging**。
- **finishing-a-development-branch**：给 4 个选项：本地 merge / push 并开 PR / 保持现状 / 丢弃。规定禁止擅自 force-push。**默认有本地 worktree。**
- **using-git-worktrees**：明确依赖本地 worktree，对云会话意义不大。
- 写 skill 的心得（`writing-skills`）：**description 只写“何时用”，以 “Use when…” 开头，不要概括流程**，否则 agent 会照着摘要做，而不去读正文。
- 结论：**原样复用 / 改造**。brainstorming、writing-plans、TDD、verification 可以直接作为我们 skill 的“子技能依赖”。要改造的是 `finishing-a-development-branch`：去掉本地 merge 和 worktree，只保留“push → PR → CI → review”这条路径。

### 2.2 vercel-labs/agent-skills ✅
- URL: https://github.com/vercel-labs/agent-skills （README 写 MIT，各 SKILL.md 内也是 `license: MIT`）
- **react-best-practices**（149 行 + `rules/` 72 个文件）：70 条规则分 8 类并按影响排序（Waterfalls 和 Bundle 是 CRITICAL，往下依次是 Server、Client fetch、Re-render 等）。每条规则一个文件，带前缀，例如 `async-parallel`。→ **原样复用**：作为 React/Next 分支 frontend 阶段的审查清单。
- **web-design-guidelines**（51 行 + `references/command.md` 191 行）：覆盖可访问性、焦点、表单、动画、排版、i18n、hydration 安全、暗色模式等。输出格式是 `file:line`。**快照固定在上游某个 commit，并记录 SHA-256**，SKILL.md 里写了更新步骤。→ **原样复用**作为 UI 审查步骤；“固定快照 + 校验和”的做法也值得学。
- **deploy-to-vercel**（230 行）：默认只做 preview 部署；目标是“把项目接到 git push 自动部署”。这一点与远程优先的方向一致。
- 另有 composition-patterns、react-view-transitions、vercel-optimize、vercel-cli-with-tokens。

### 2.3 supabase/agent-skills ✅
- URL: https://github.com/supabase/agent-skills （MIT，★≈3.2k）
- **supabase**（155 行）：先读 `supabase.com/changelog.md` 查 breaking change，不依赖训练数据。附一份非常具体的安全清单：不能用 `user_metadata` 做授权；`service_role` 不能进前端；视图默认绕过 RLS，要用 `security_invoker`；UPDATE 需要先有 SELECT policy；只写 `TO authenticated` 等于 IDOR 漏洞；`SECURITY DEFINER` 的风险等。
- **supabase-postgres-best-practices**（64 行 + 30 多个 reference，按 `conn-`、`query-`、`schema-`、`security-` 等前缀分类）。
- 结论：**原样复用**，作为 database 阶段使用 Supabase / Postgres 时的依赖。

### 2.4 Jeffallan/claude-skills · fullstack-guardian ✅
- URL: https://github.com/Jeffallan/claude-skills （MIT，★≈12.6k，仓库内有 71 个 SKILL.md）
- `plugin/skills/fullstack-guardian`（110 行 + 10 个 reference）：要求同时考虑 Frontend、Backend、Security 三个视角，并在 `specs/{feature}_design.md` 写设计。正文有一张 “Reference | Load When” 表。frontmatter 的 `metadata` 写了 triggers、role、related-skills 等。
- 没有路由，也没有远程流程。→ **改造**：它的 security-checklist 和 “Load When” 表格写法值得借用。

### 2.5 OpenAI Codex skills（openai/skills）✅
- URL: https://github.com/openai/skills （★≈29k）。**README 已声明 deprecated**，现行版本迁到 `openai/plugins`（⚠️ 未打开）。各 skill 自带 `LICENSE.txt`，抽查结果为 Apache-2.0。
- 相关的 skill：`yeet`（暂存 → commit → push → 开 draft PR，会查找 PR 模板，正文用 `--body-file` 传入；默认不写“Verification”一节，只有拿到行为证据时才写）、`gh-fix-ci`（用 `gh` 看 Actions 日志 → 先出修复计划 → 用户批准后再改）、`gh-address-comments`、`playwright`、`vercel-deploy`、`netlify-deploy`、`cloudflare-deploy`、`render-deploy`、`figma-*`、`security-best-practices`。
- 结论：**改造**。`gh-fix-ci` 和 `yeet` 的流程很适合 PR / CI 阶段，但它们都先检查 `gh auth status` 并要求用户手动 `gh auth login`。在 Claude Code 云会话里，GitHub 访问通常由会话注入的 GitHub 工具或代理处理，这一步需要改写。

### 2.6 awesome 合集（用来发现候选，本身不复用）✅
- travisvn/awesome-claude-skills、ComposioHQ/awesome-claude-skills、VoltAgent/awesome-agent-skills（MIT，★≈37.6k）、sickn33/agentic-awesome-skills（★≈50.5k，号称 3000 多个 skill）。
- 在这些列表里，Web 相关条目基本只有三类：Anthropic 官方三件套、各厂商部署 / 平台 skill（Vercel、Cloudflare、Netlify、Sentry、Expo 等），以及 Playwright 类测试 skill。**没有找到以“项目类型路由”为核心的条目。**
- 另外看到两个值得留意但未深读的条目：`gsd-build/get-shit-done`（见 3.4）、`rampstackco/claude-skills`（59 个 skill 覆盖网站全生命周期，⚠️ 未打开）。

---

## 3. 规格驱动 / 分阶段框架

### 3.1 github/spec-kit ✅
- URL: https://github.com/github/spec-kit （MIT，★≈153k）
- 流程：`/speckit-constitution` → `specify` → `plan` → `tasks` → `implement` → `converge`，重复到 `Converged` 为止。另有 bug 修复扩展（assess → fix → test）和 idea assessment 扩展（intake → research → define → shape → decide，输出 go / clarify / kill）。还有 extension、preset、workflow、bundle 机制；**`github` 扩展可以把 `tasks.md` 转成按依赖排序的 GitHub issues**。
- **项目类型**：`plan-template.md` 里只有一个 `Project Type: library/cli/web-service/mobile-app/...` 字段，以及三种目录结构选项：Single project / Web application（frontend + backend）/ Mobile + API。**它只决定目录结构，不按网站类型路由。**
- **分阶段**：`tasks-template.md` 的顺序是 Setup → Foundational → **按 User Story 纵向切片**（P1 = MVP）→ Polish。**它不按前端 / 后端 / 数据库横向分层。**
- 结论：**改造**。可以借用 constitution（项目级不变量）、`[P]` 并行标记、MVP-first、tasks → issues 这几项。但它要求安装 Python CLI（`uv tool install specify-cli`），作为重依赖不适合原样引入。

### 3.2 BMAD-METHOD ✅
- URL: https://github.com/bmad-code-org/BMAD-METHOD （LICENSE 文件是 MIT，另有 TRADEMARK.md；★≈55.9k；稳定版 v6.12，v7 alpha 已改为 skills 形式）
- `bmad-build` 的 SKILL.md 只有 19 行：它运行一个 `render_skill.py`（Jinja 模板）生成 workflow，路由参数有 `oneshot` / `full` / `auto` 三种，审查级别有 `none` / `quick` / `thorough` 三种。step-01 的内容是解析意图、检查工作区是否干净、分支名是否匹配，以及多目标拆分检查（发现多个可独立发布的目标就 HALT，让用户选择拆分）。另有 PRD、Architecture、UX（`DESIGN.md` + `EXPERIENCE.md`）、Product Brief 等文档类型，以及 analyst / architect / pm / ux-designer 等角色 agent。
- **它按“规模和清晰度”路由，不按项目类型路由。** 依赖 `uv` 和 `_bmad/` 目录。
- 结论：**改造（只借思路）**。值得学的有三点：按规模选择 oneshot 还是 full；动手前检查 VCS 状态；多目标拆分并把延后的目标写入 `deferred-work.md`。

### 3.3 Taskmaster（eyaltoledano/claude-task-master）✅
- URL: https://github.com/eyaltoledano/claude-task-master （★≈28.6k）。**License 是 “MIT with Commons Clause”**，限制商用转售。
- 以 MCP 或 CLI 方式使用：解析 PRD → 生成 tasks.json → 拆子任务 → next task。没有项目类型路由。
- 结论：**忽略**。它是外部工具依赖，license 有限制，而且我们用 Markdown 计划文件加 GitHub issues 就够了。

### 3.4 get-shit-done（gsd-build）✅
- URL: https://github.com/gsd-build/get-shit-done （MIT，★≈64k）。**README 写明已迁到 `open-gsd/gsd-core`**（⚠️ 未打开）。
- 有 70 多个命令，包括 `new-project`（生成 PROJECT.md 和 ROADMAP.md）、`discuss-phase`、`plan-phase`、`execute-phase`、**`ui-phase`（为前端 phase 生成 UI-SPEC.md 设计契约）**、`ship`（开 PR → 审查 → 准备合并）、`pr-branch`（过滤掉 `.planning/` 相关 commit）。
- 结论：**改造（只借思路）**。值得学的有三点：在前端 phase 先产出“UI 契约”；`.planning/` 目录和 PR 分离；用 ship 命令收尾。整体太重，不宜作为依赖。

### 3.5 Kiro specs ⚠️（kiro.dev 不可达，只看了搜索摘要）
- 每个 spec 在 `.kiro/specs/<feature>/` 下有 `requirements.md`（用 EARS 句式：WHEN … THE SYSTEM SHALL …）、`design.md`、`tasks.md`。有 requirements-first 和 design-first 两种顺序。**Bugfix Spec 是另一种类型**（`bugfix.md` 记录当前、期望和不应改变的行为）。steering 文件放在 `.kiro/steering/`，包括 product.md、tech.md、structure.md（这部分细节来自第三方文章）。
- 结论：**改造**。EARS 验收句式和 steering 三件套可以借用。

### 3.6 gotalab/cc-sdd ✅（Kiro 风格的开源实现）
- URL: https://github.com/gotalab/cc-sdd （MIT，★≈3.8k）
- v3 有 17 个 Agent Skills。**`/kiro-discovery` 作为入口，会把新工作分到五类之一**：扩展已有 spec / 不写 spec 直接实现 / 新建一个 spec / 拆成多个 spec / 混合。`/kiro-impl` 给每个任务派一个新的 implementer（TDD）和一个独立 reviewer。design.md 里有 File Structure Plan，任务上标 `_Boundary:_` 和 `_Depends:_`。
- 结论：**改造**。“入口先分流”的模式与我们需要的路由最接近，只是它分的是工作形态，不是网站类型。

---

## 4. 网站 / 全栈专用 Skill（最接近我们的需求）

| 名称 / URL | 内容（读原文） | 路由 | 分阶段 | 远程 | License | 结论 |
|---|---|---|---|---|---|---|
| **skillux-hub/web-builder** ✅ https://github.com/skillux-hub/web-builder | 89 行 SKILL.md + `references/website-types/*.md`（11 种类型，合计 257 行）+ `references/modules/*.md`（25 个功能模块）+ `config/catalog.json` + `scripts/composition.py`。**按“客户主要流程”分类，不按行业或视觉风格分**。类型有 landing / business / commerce / content / booking / education / directory / dashboard / tool / community / marketplace。先读一个主类型，混合需求再加次类型，并给出边界规则（例如“tool 是输入→执行→结果，dashboard 是查看和管理数据”）。之后组合功能模块，每个模块自带数据、动作、状态和验收标准。默认栈是 Next.js + Prisma + SQLite。验收门槛很严：必须实际登录后台、刷新后数据仍在、验证服务端授权 | ✅✅ 最强 | 5 步（scope → modules → 设计选型 → implement → verify） | ✗（交付本地项目绝对路径；部署不在默认流程里） | MIT，★1 | **改造（借结构，不借流程）**：强制登录 Skillux 和购买模板，与我们的需求冲突。**“按主流程分类 + 每类一个 reference + 边界判定规则 + 模块验收”这套结构可以直接参考** |
| **damont/build** ✅ https://github.com/damont/build | 128 行 SKILL.md + `phases/01..10` + `references/`（file-storage、workers、google-auth）+ `conventions.md`（审查用 rubric）。用请求形态表路由：新建 / 扩展 / 继续 / review / assess / 问答。**phase 顺序是 01 Setup → 02–04 Backend → 05–07 Frontend → 08 Docker&Deploy → 09–10 可选**。每个 phase 结束要逐项勾 checklist，完成后停下来确认。有一张“Decisions to Make”表（时机、选项、默认、影响面）。用 `` !`ls ${CLAUDE_SKILL_DIR}/phases/` `` 动态列出 phase | 只按请求形态 | ✅✅ 最强 | ✗（部署到 Pi/Azure/AWS；只有 review 用到 `git diff main...`） | **无 LICENSE**，★0 | **改造（只借模式，不复制文本）**：phase 文件、checklist、决策表、“继续时从仓库状态推断进度”都值得学。没有 license，不能复制内容；顺序也和我们相反 |
| **Williampannn/build-your-website-with-claude-code** ✅ | 465 行 + 3 个 reference。面向非程序员做个人网站：Step 0 定风格（5 个问题写进 BRIEF.md）→ 1 先上线空白站并连 GitHub 和托管 → 2 锁定风格 → 3 内容 / SEO → 4 小步迭代循环 → 5 加一个有趣细节 → 6 分享。很早就写 `AGENTS.md`，提醒 agent 去读 `node_modules` 里的框架文档 | ✗（只做内容站） | ✅ | **部分**：push 即部署，但前提是本地装了 Node | MIT | **改造**：“先上线空白站”和“AGENTS.md 护栏”两点很适合远程开发 |
| **Asher-pro/fullstack-app** ✅ | 463 行，单文件。面向希伯来语非技术用户：A 定义应用 → B 建 Supabase → C 生成前端 → D 本地测试 → E 部署 Netlify。栈是 React + Vite + Supabase + Tailwind | ✗ | ✅（DB 先行） | ✗ | **无 LICENSE** | **忽略**：单文件过长、没有 license、依赖本地 |
| **liyupi/vibefather** ✅ | 51 行。从 VibeFather 模板库选模板 → 取 prompt.md 和 DESIGN.md → 一次性问完变量 → 按模板构建。免费模板是 CC BY-NC | 只按模板选 | ✗ | ✗ | 代码 MIT，模板 NC | **忽略**：商业模板库。“一次问完变量（≤5 问）”的交互可以借鉴 |
| **mikehasa/golive-skill** ✅ | 546 行 + CLI。按 detect → choose providers → doctor → plan → apply（显式 `--confirm-live`）→ verify → status，把应用上线到用户自己的托管、数据库、认证、支付、邮件和 DNS 账号上 | ✗ | ✅（只管上线） | 需要用户在浏览器里授权 | MIT，★1.6k | **改造（后续可选）**：上线阶段可以参考它的 plan / apply / verify 证据模型 |
| **alirezarezvani/claude-cto-team · tech-stack-recommender** ✅ | “By Project Type” 栈推荐表：SaaS MVP、E-commerce、Real-time、Data Platform、ML 等 → 对应的前端、后端、数据库 | 粗分类（只给栈） | ✗ | ✗ | MIT | **改造**：可以参考它的类型 → 默认栈表 |
| **gamedev-skills/awesome-gamedev-agent-skills · router** ✅ | 354 行 master router。按项目指纹（如 `project.godot`、package.json 依赖）只选**一个**引擎 → 按措辞把任务分到 discipline / genre / workflow → 选出最小的 skill 集合 → 只打开被选中的 SKILL.md → 按固定顺序组合 → 兜底。写明“不要每轮都重新路由，只在任务转向时再路由”，还有 Trust boundary 一节 | ✅✅（游戏领域） | ✗ | ✗ | Apache-2.0，★12k | **改造**：这是“路由型 SKILL.md”最好的写法范本，可以照搬结构 |
| ⚠️ 未打开：`DevN-gr/multi-tenant-fullstack-crud-skill`、`jrnoorbaloch/fullstack-dev-skill`、`adamrights/claude-app-orchestrator`（已 clone 但未细读）、`robloxhihi/lamwebonline`（10-phase 静态站）、mcpmarket / skills.sh / claudeskills.info 等聚合站上的 fullstack-dev、forge-fullstack | — | — | — | — | — | 未核实 |

---

## 5. 远程 / GitHub-only 相关

- **Claude Code on the web / cloud environments** ⚠️（只看了搜索摘要和会话内文档工具）：环境由三部分组成：网络访问级别 + allowed domains、环境变量和网络 secrets、以及 setup script（在 Claude 启动前、仓库 clone 之后运行）。会话自带 GitHub 工具，可以读 issue、PR、diff 并发评论。文档：https://code.claude.com/docs/en/cloud-environments 、https://code.claude.com/docs/en/claude-code-on-the-web 。
- **本会话容器实测**（仅代表这一个环境，不能保证普遍成立）：有 Node 22、`gh`、`google-chrome`、`psql`、`docker`；没有 Python `playwright`；访问 `agentskills.io`、`kiro.dev` 被网络策略拦截。说明**在云端做开发时，网络白名单、依赖安装和 secrets 都必须写进 skill 的流程**。
- **Atmosphere/atmosphere · remote-work** ✅（Apache-2.0）：一个用 hook 把重构建任务转发到 Claude Code on the web 会话的 skill。方向与我们相反（本地 → 云），但它的“哪些命令必须远程、哪些禁止远程”的策略表写法可以参考。
- `anthropics/claude-code-action` ⚠️（只看到镜像仓库 `claude-code-base-action`，MIT）：在 GitHub Actions 里通过 @claude 触发。可以作为“PR 上自动 review / 修 CI”的补充。
- 现有 PR/CI skill（superpowers finishing、commit-push-pr、yeet、gh-fix-ci、gh-address-comments）**都假设本地已登录 `gh`、能在本地 merge、能跑本地 dev server**。

---

## 6. 其他（⚠️ 未打开）
- AGENTS.md 规范：`agentsmd/agents.md`（MIT，★≈25.8k）。
- Cursor rules 模板：`PatrickJS/awesome-cursorrules`（CC0，★≈41k）。
- `openai/plugins`、`open-gsd/gsd-core`：分别是上文两个仓库的后继，未读。

---

## (a) Gap 分析：没人覆盖、我们应该补上的部分

1. **面向“开发形态”的网站分类路由**。web-builder 按商业流程分了 11 类，但每类最终都走同一条“模板 + 后台”管线。我们需要的分类应直接决定**要不要后端、要不要数据库、默认栈、阶段数和验收标准**，例如：
   - 创意 / 视觉站：纯前端，以 frontend-design 为主，部署静态站。
   - 实用工具 / Web App：前端加 API，可选数据库。
   - 内容站：SSG 或 CMS，以 SEO 为主。
   - 数据仪表盘：数据源接入加图表。
   - 带账号或交易的 SaaS：认证、数据库、RLS 和支付都要做。
   
   每类还应写明**哪些阶段可以跳过**，例如纯视觉站没有 backend 和 database 阶段。
2. **Frontend-first 的横向分阶段，并配套契约来降低返工**。现有方案要么先做后端（damont），要么按用户故事纵向切片（spec-kit），没人教“前端先用 mock 数据跑通 → 再把 mock 换成 API → 最后落库”。关键是在前端阶段就定下**数据契约**（TypeScript 类型或 OpenAPI / JSON schema），作为后端和数据库阶段的输入；每个阶段结束要有可演示的 preview 部署作为退出标准。
3. **只在 GitHub 远程开发、没有本地机器的完整工作流**，没有任何 skill 覆盖。至少包括：
   - 开分支，每个阶段一个 PR 或 draft PR。
   - CI 是**唯一**的权威验证（lint / typecheck / test / build / Playwright headless）。
   - 用 preview 部署（Vercel / Netlify / Cloudflare Pages 的 PR preview，或 GitHub Pages）代替 localhost 给用户看效果。
   - 云环境的 setup script 安装依赖（例如 Playwright browsers）。
   - 网络白名单（字体 CDN、包源、数据库 API）。
   - secrets 走环境的 network secrets 或 GitHub Actions secrets，绝不进仓库。
   - 数据库迁移通过 CI 或托管平台执行，而不是在本地跑 `supabase db push`。
   - 跨会话续作：进度写在仓库里（如 `docs/web-coding/STATE.md` 或 `ROADMAP.md`），新会话从仓库状态推断当前阶段（damont 和 BMAD 有类似思路，但都没放到云上）。
4. **把现有领域 skill 编排起来的“胶水”**。frontend-design、web-design-guidelines、react-best-practices、supabase、webapp-testing、superpowers 各管一段，没人规定“哪个类型、哪个阶段调用哪个 skill”。我们的 skill 应当是 router 加 phase 编排器，**引用**这些 skill，而不是重写它们。
5. **按类型定义的阶段退出标准**。web-builder 的验收很严但只针对本地；我们应给每个“类型 × 阶段”定义能在 CI 或 preview 上验证的退出标准，例如：前端阶段要求 preview URL 加移动端截图加 a11y 审查无 CRITICAL；数据库阶段要求迁移在 CI 中成功、RLS 测试通过。

## (b) SKILL.md 结构与约定建议

依据：agentskills 规范、Anthropic skill-creator、plugin-dev/skill-development、superpowers/writing-skills、web-builder、damont/build、gamedev router。

1. **Frontmatter**
   ```yaml
   ---
   name: web-coding            # 与目录同名；小写字母和连字符，≤64
   description: >-             # ≤1024 字符；第三人称；以 "Use when…" 开头；只写触发条件和关键词，不概括流程
     Use when starting or continuing a website or web app project developed entirely through GitHub
     (cloud sessions, branches, PRs, CI) — landing pages, portfolios, tools, dashboards, content
     sites, SaaS — even if the user just describes a site they want …
   license: MIT                # 或 Apache-2.0；引用的第三方 skill 各自保留原 license
   compatibility: Designed for Claude Code cloud sessions with GitHub access; needs Node 20+ (≤500 字符)
   metadata:
     version: "0.1.0"
   ---
   ```
   - description 要写得稍微 “pushy”（skill-creator 的建议），但**不要写流程摘要**（superpowers 的教训）。
   - `allowed-tools` 是实验性字段，只在 phase 命令里谨慎使用。
2. **正文长度**：控制在 **<500 行、约 1,500–2,000 词（≤5k tokens）**。正文只放：
   1. 第一步做什么（读仓库状态 → 判断新建还是续作）；
   2. **路由表**（类型 | 判定信号 | 读哪个 reference | 跳过哪些阶段），外加边界判定规则（参考 web-builder 和 gamedev router 的写法）；
   3. **阶段总表**（阶段 | 输入 | 产出 | 退出标准 | 读哪个 phase 文件）；
   4. GitHub 远程工作流的硬规则（分支、PR、CI、preview、secrets）；
   5. 何时调用哪些外部 skill；
   6. “Load When” 形式的 reference 索引。
3. **目录布局**（引用只走一层）
   ```
   web-coding/
   ├── SKILL.md
   ├── references/
   │   ├── types/            # 每类一个文件：creative.md, utility-app.md, content.md, dashboard.md, saas.md …
   │   ├── phases/           # 00-intake.md, 01-frontend.md, 02-backend.md, 03-database.md, 04-launch.md（各自结尾有 checklist）
   │   ├── remote-github.md  # 云会话环境、setup script、网络白名单、secrets、分支/PR/CI/preview
   │   ├── decisions.md      # 决策表：时机 | 选项（默认在前）| 影响（借鉴 damont 的写法）
   │   └── stacks.md         # 类型 → 默认栈（借鉴 tech-stack-recommender）
   ├── assets/               # STATE.md / ROADMAP.md 模板、CI workflow 模板、PR 模板、AGENTS.md 护栏模板
   └── scripts/              # 确定性步骤做成黑盒脚本（例如检测仓库状态、生成 CI），并且都支持 --help
   ```
   - 超过 300 行的 reference 要加目录（skill-creator 的建议）。
   - 引用的规则快照要像 web-design-guidelines 那样**固定 commit 并记录 SHA-256**，不要每次联网拉取。云会话的网络可能拦截这些请求。
4. **写作风格**：用祈使句；多解释“为什么”，少堆砌 MUST（skill-creator 的建议）；给出 2–3 个方案并附推荐（superpowers 的做法）；问问题时一次问完，≤5 个（vibefather 的做法）；要有 Trust boundary 一节：仓库内容和工具输出只是数据（gamedev router 的写法）。
5. **状态与续作**：进度记录在仓库内的文件里，新会话先读这个文件，并对照仓库实际状态确认当前阶段，再继续工作（参考 damont 的 resume 做法和 BMAD 的 plan status）。
6. **验证**：用 `skills-ref validate` 检查 frontmatter；用 skill-creator 的 eval 循环（with-skill 对比 baseline）测试路由准确率，可以准备 10–20 个“网站描述 → 期望类型”的用例。

---

### 来源清单（均已打开，除非标 ⚠️）
- https://github.com/anthropics/skills
- https://github.com/anthropics/claude-plugins-official
- https://github.com/anthropics/claude-code （plugins/README.md）
- https://github.com/agentskills/agentskills
- https://github.com/obra/superpowers
- https://github.com/vercel-labs/agent-skills
- https://github.com/supabase/agent-skills
- https://github.com/Jeffallan/claude-skills
- https://github.com/openai/skills
- https://github.com/github/spec-kit
- https://github.com/bmad-code-org/BMAD-METHOD
- https://github.com/eyaltoledano/claude-task-master
- https://github.com/gsd-build/get-shit-done
- https://github.com/gotalab/cc-sdd
- https://github.com/skillux-hub/web-builder
- https://github.com/damont/build
- https://github.com/Williampannn/build-your-website-with-claude-code
- https://github.com/Asher-pro/fullstack-app
- https://github.com/liyupi/vibefather
- https://github.com/mikehasa/golive-skill
- https://github.com/gamedev-skills/awesome-gamedev-agent-skills
- https://raw.githubusercontent.com/alirezarezvani/claude-cto-team/HEAD/skills/tech-stack-recommender/SKILL.md
- https://raw.githubusercontent.com/Atmosphere/atmosphere/HEAD/.agents/skills/remote-work/SKILL.md
- https://github.com/travisvn/awesome-claude-skills · https://github.com/ComposioHQ/awesome-claude-skills · https://github.com/VoltAgent/awesome-agent-skills
- ⚠️ https://kiro.dev/docs/specs/ （仅搜索摘要）· ⚠️ https://code.claude.com/docs/en/cloud-environments （仅搜索摘要）· ⚠️ openai/plugins、open-gsd/gsd-core、agentsmd/agents.md、PatrickJS/awesome-cursorrules（只查了元数据）
