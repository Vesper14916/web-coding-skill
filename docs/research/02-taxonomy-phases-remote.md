# 02 网站分类 × 分阶段开发 × 纯 GitHub 远程工作流（调研报告）

> 调研日期：2026-11-29。读者：设计 "Web Coding Skill" 的人。对象用户：中文母语、非专业工程师的研究者，全部开发通过 Claude Code on the web（云端 session）+ GitHub + GitHub Actions + Vercel 完成。

## 0. 先说清楚：来源和局限

- 本 session 的网络是 **Limited** 级别、只放行默认白名单（我用 get_environment 确认过：`allowed_hosts` 为空）。所以能打开的只有 `code.claude.com`、`github.com`、`raw.githubusercontent.com` 这类主机。**`vercel.com`、`kiro.dev`、`github.github.com`（spec-kit 官网）打不开**（DNS 解析失败，就是被白名单挡了）。
- 补救办法：spec-kit、BMAD、Kiro、GitHub Docs、Supabase、Cloudflare、Astro、Next.js、npm 都读的是它们在 GitHub 上的**源文件**（raw.githubusercontent.com），内容和官网一致。
- **Vercel 的说法全部没有打开原文**，只来自搜索摘要，正文里都标了【未核实】。要核实的话，得在环境里放行 `vercel.com`。
- 下面每条不显而易见的说法都附了 URL，只引用我实际打开过的页面。"Application Holotypes"（Jason Miller, 2019）这类经典分类的原文站点打不开，只作为背景提一句，不引用。

---

## A. 网站 / Web 应用分类

### A1. 已有的几种分法（可以借用的坐标轴）

| 分法 | 核心维度 | 来源 |
|---|---|---|
| Astro 的 "content-driven vs app-like" | 主要价值是**展示内容**，还是**浏览器里的复杂交互**。Astro 自述是为 "content-rich websites" 设计的：营销站、博客、作品集、落地页、文档、电商。应用型框架则 "excel at building more complex, application-like experiences" | [why-astro.mdx](https://raw.githubusercontent.com/withastro/docs/main/src/content/docs/en/concepts/why-astro.mdx) |
| web.dev 的 "Rendering on the Web" 光谱 | 静态渲染 → SSR → CSR。URL 能预知、以内容为主的用静态；个性化或实时内容用 SSR；交互很重的用 CSR 加代码分割；可以按页混用 | [rendering-on-the-web](https://raw.githubusercontent.com/GoogleChrome/web.dev/main/src/site/content/en/blog/rendering-on-the-web/index.md) |
| Astro 的 "默认静态，按需上服务器" | 默认全部预渲染。只有个性化、cookies、API endpoint、server islands 这类功能才需要 adapter 和服务器 | [on-demand-rendering.mdx](https://raw.githubusercontent.com/withastro/docs/main/src/content/docs/en/guides/on-demand-rendering.mdx) |
| 托管平台的使用条款 | GitHub Pages 明确不打算当在线商业、电商或商业 SaaS 的免费主机。站点不超过 1 GB，软限制 100 GB/月带宽，部署 10 分钟超时 | [github-pages-limits.md](https://raw.githubusercontent.com/github/docs/main/content/pages/getting-started-with-github-pages/github-pages-limits.md) |

**结论**：对一个人开发来说，最能把项目分开的轴不是"行业"或"页面长什么样"，而是 **"数据在哪里、谁会写数据"**。由此得到一个持久化分级，我建议 Skill 把它当成路由的主轴：

| 级别 | 数据形态 | 典型实现 | 需不需要 backend/DB |
|---|---|---|---|
| **L0** | 没有数据，或数据写死在代码里 | 纯静态 HTML/Astro | 都不需要 |
| **L1** | 作者自己维护的内容，构建时读取 | Markdown/MDX/JSON 放在 git 里（本仓库 `data/atlas.json` 就是例子） | 不需要（git 就是数据库，CI 校验就是约束） |
| **L2** | 访客自己的数据，只在他的浏览器里 | localStorage / IndexedDB / 文件导入导出 | 不需要 |
| **L3** | 需要服务器保管，但只有一个用户或一个管理员写 | SQLite/D1/Supabase，带一个简单 auth | 需要 |
| **L4** | 多用户、互相看见、有权限 | Postgres（Supabase）+ RLS + auth | 需要，而且是重点 |
| **+AI** | 核心价值来自服务端调用 LLM/外部 API | 服务端 route 加密钥 | 至少要一个 backend（不能把密钥放进浏览器） |

### A2. 建议的 5 个路由类别（加 2 个修饰标签）

把"AI"和"收钱/电商"做成**修饰标签**，不单独成类。原因是它们能叠加在任何一类上，会带来额外的风险和阶段，但不改变主干结构。这样做能让主类别保持互斥（MECE）。

#### ① 展示型 Showcase（营销、落地页、作品集、创意或实验站）
- **目标**：让人看见、记住、点一下 CTA；创意站则是"体验本身"。
- **完成标准**：设计稿或参考站的感觉到位了；Lighthouse 性能和可访问性达标；移动端没问题；部署到自定义域名；有 OG 图和基础 SEO；表单（如果有）能收到。
- **2026 默认栈**：Astro（静态输出）。重交互或 WebGL 的创意站用 Vite + React/Three.js。托管选 Vercel、Cloudflare Pages 或 GitHub Pages（非商业时）。表单用第三方服务，不自己写后端。
- **需要的阶段**：只有前端。没有 backend/DB 阶段（L0）。
- **主要风险**：过度设计；字体和大图把仓库撑大（见 C 部分的大文件问题）；动画伤性能和可访问性；拿 GitHub Pages 做商业站违反条款。

#### ② 内容型 Content（博客、文档、学术主页、知识库、研究档案）
- **目标**：长期、低成本地发布和维护文字与结构化内容。
- **完成标准**：内容模型（collection schema）定好了；CI 会校验内容（frontmatter 或 JSON schema）；有列表、标签、搜索、RSS 或 sitemap；新增一篇内容只需要加一个文件。
- **2026 默认栈**：Astro + Content Collections（Markdown/MDX/JSON 放在 git）；托管用 Vercel 或 Cloudflare Pages。纯文档也可以考虑 Starlight（Astro 的文档主题）。
- **需要的阶段**：前端，加一个**"内容契约"阶段**（schema 加校验脚本）。DB 就是 git（L1），通常不需要 backend；评论、订阅交给第三方。
- **主要风险**：schema 没想清楚，内容一多就很难迁移；把用户数据（评论、点赞）硬塞进静态站；多个 agent 同时改同一个大 JSON 文件会频繁冲突（见 C）。

#### ③ 工具型 Utility（计算器、转换器、单页小工具、交互式可视化、个人效率工具）
- **目标**：完成一个明确的任务：输入 → 处理 → 输出。
- **完成标准**：核心计算有单元测试（拿固定输入对比预期输出）；边界输入和错误提示都处理了；数据只在本地，能导出导入；离线或刷新后状态不丢（如果需要）。
- **2026 默认栈**：Vite + React（或 Svelte）+ TypeScript；数据放 localStorage 或 IndexedDB（L2）；静态托管。
- **需要的阶段**：前端，加**纯逻辑层**（可测的函数）。通常不需要 backend/DB；一旦需要"跨设备同步"或"分享链接"，就升级成 ④。
- **主要风险**：功能蔓延；把核心逻辑写进 UI 组件，导致没法测；浏览器存储被清空后数据就没了，要提供导出。

#### ④ 数据应用型 Data App（CRUD/SaaS、仪表盘、个人数据库、预约或报名、社区论坛）
- **目标**：让用户登录后创建、查看、修改自己的（或共享的）数据。
- **完成标准**：auth 能用；每张表都有权限策略（RLS）并经过测试；migration 全部在仓库里，可以从零重建；有 seed 数据；Preview 环境连的是隔离的数据库；有备份或恢复方案；空、加载、错误三种状态都覆盖了。
- **2026 默认栈**：Next.js（App Router）+ Supabase（Postgres + Auth + RLS）+ Vercel。轻量的单用户场景可以用 Cloudflare Workers/Pages + D1（SQLite 语义，Time Travel 支持恢复到 30 天内任意一分钟，[d1/index.mdx](https://raw.githubusercontent.com/cloudflare/cloudflare-docs/production/src/content/docs/d1/index.mdx)）。
- **需要的阶段**：前端 → 后端 → DB **全部需要**，而且 DB 和权限是风险最高的一段。
- **主要风险**：**RLS 漏开**。Supabase 要求在 exposed schema 里的每张表都开 RLS，而且 "Never use a secret key in the browser"（[row-level-security.mdx](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/database/postgres/row-level-security.mdx)）。其他风险：preview 部署连上了生产库；改 schema 后类型没同步；社区类还要处理 UGC 审核和滥用（建议单独标成高风险）。

#### ⑤ AI 应用型 AI App（对话、RAG、文档问答、生成类工具）
> 也可以做成任何类别上的 "+AI" 标签。如果核心价值就是 LLM 输出，建议单独成一类，因为它的阶段顺序不一样（见 B4）。
- **目标**：模型输出对用户有用、稳定、成本可控。
- **完成标准**：有一组固定的评测样例（输入 → 可接受的输出判据）；有流式输出、超时和失败重试；密钥只在服务端；有用量或成本上限；提示词放在代码里管理版本。
- **2026 默认栈**：Next.js（route handler 或 server action）+ Vercel；需要存会话或向量时，用 Supabase（Postgres + pgvector）。
- **需要的阶段**：先做 backend spike（验证模型能力和成本），再做前端，最后做 DB。
- **主要风险**：把密钥放进前端（`NEXT_PUBLIC_*` 变量会在构建时内联进客户端代码，[Next.js env docs](https://raw.githubusercontent.com/vercel/next.js/canary/docs/01-app/02-guides/environment-variables.mdx)）；成本失控；没有评测，输出质量无法回归。

#### 修饰标签
- **+Commerce（收钱或电商）**：一个人开发时，默认用托管结账（Stripe Checkout、Shopify、Lemon Squeezy 之类），**不要自己处理卡号**。GitHub Pages 不适合这类站（见上表）。【Vercel Hobby 计划不允许商业用途，这一条只在搜索摘要里看到，未核实】
- **+Community（多人 UGC）**：强制走 ④，另外加审核、举报、限流和隐私条款检查。

### A3. 路由问题（3–5 个，按顺序问）

1. **"访客除了看，还要在网站上留下或保存任何东西吗？"**
   不留 → ①/②/③；留，而且要跨设备或给别人看 → ④。
2. **"网站里的主要内容是谁写的？多久更新一次？"**
   作者自己定期写文章或数据 → ②（L1，内容放 git）；基本不更新 → ①。
3. **"打开网站的人主要是来'看'，还是来'用'（输入东西、拿到结果）？"**
   看 → ①/②；用 → ③（数据只在自己浏览器）或 ④（需要账号）。
4. **"需要登录吗？不同的人能看到的东西不一样吗？"**
   是 → ④（L4，必须做 RLS）；只有你自己一个管理员 → L3，可以简化。
5. **"核心功能是不是要调用 AI 模型或付费 API？要不要收钱？"**
   是 → 加 +AI / +Commerce 标签，调整阶段顺序和密钥方案。

> 实操建议：每个问题都给选择题，外加一个"我不确定"。选"不确定"时，按更低的持久化级别（L0/L1）先做，等真的需要了再升级。升级的路径是 ①→②→③→④，每升一级只多加一个阶段。

---

## B. 阶段模型：Frontend → Backend → Database

### B1. 三个 spec-driven 框架是怎么做的（摘要）

**GitHub Spec Kit**
- 流程：`constitution`（每个项目一次，定原则）→ `specify`（只写 what/why，不谈技术栈）→ `clarify` → `plan`（这里才选技术栈和架构）→ `checklist` → `tasks` → `analyze`（只读检查 spec、plan、tasks 之间的冲突）→ `implement` → `converge`（对比代码和 spec，没收敛就追加任务）。另有一条短路径：specify → plan → tasks → implement → converge。每一步都要"review the result before moving on"（[quickstart.md](https://raw.githubusercontent.com/github/spec-kit/main/docs/quickstart.md)）。
- plan 阶段**同时**产出 `data-model.md`（实体）和 `contracts/`（API 契约），还有 `research.md` 和 `quickstart.md`。文件创建顺序是 **"contracts first" → 测试（contract → integration → e2e → unit）→ 源码**。实现前有 "Phase -1 Gates"：Simplicity（≤3 个项目、不做 future-proofing）、Anti-Abstraction（直接用框架，单一模型表示）、Integration-First（契约定义好了吗？契约测试写好了吗？），并且 "Prefer real databases over mocks"（[spec-driven.md](https://raw.githubusercontent.com/github/spec-kit/main/spec-driven.md)）。

**BMAD Method（v6 稳定版，v7 预览中）**
- 按规模选路径：trivial 直接改；单 session 直接 `bmad-build`；Epic 由 PO 写需要求再切成按构建顺序排列的 stories；Project 级（多 epic 或大约 20+ session）才需要 PRD、architecture、UX。"Use more planning when the work carries high risk, unclear requirements, broad architectural reach…"（[choose-a-planning-path.md](https://raw.githubusercontent.com/bmad-code-org/BMAD-METHOD/main/docs/plan/choose-a-planning-path.md)，[README](https://github.com/bmad-code-org/BMAD-METHOD)）。
- architecture 只是一根"脊柱"：**只记录那些两个人各自独立去做就会做得不兼容的决定**（边界、状态怎么改、谁拥有共享数据）。stack、目录、完整数据形状只是起点，"code owns them once it exists"。另有一个 readiness gate，检查 "stories do not depend on decisions nothing records"。UX 用 `DESIGN.md`（外观）和 `EXPERIENCE.md`（行为、状态、可访问性）（[design-ux-and-architecture.md](https://raw.githubusercontent.com/bmad-code-org/BMAD-METHOD/main/docs/plan/design-ux-and-architecture.md)）。
- 早期、高风险、打基础的 story 要人盯着做，因为"they set patterns later stories follow"。

**Kiro（AWS）**
- 每个 feature 在 `.kiro/specs/<feature>/` 下放三个文件：`requirements.md`、`design.md`、`tasks.md`。requirements 由 user story 加 EARS 风格的验收标准组成，例如 "WHEN a new issue is created, THE Issue_Manager SHALL …"；tasks 是带复选框、编号的清单，每条末尾用 `_Requirements: x.y_` 回指需求，中间插着 checkpoint 任务，可选的测试任务用 `*` 标出来（这是 Kiro 官方仓库自己的 spec：[requirements.md](https://raw.githubusercontent.com/kirodotdev/Kiro/main/.kiro/specs/github-issue-automation/requirements.md)，[tasks.md](https://raw.githubusercontent.com/kirodotdev/Kiro/main/.kiro/specs/github-issue-automation/tasks.md)）。另有 steering（长期的项目约定）和 hooks（[Kiro README](https://github.com/kirodotdev/Kiro)）。kiro.dev 文档打不开，Requirements-First 和 Design-First 两种模式只从搜索摘要里看到，未核实。

**Claude Code 官方建议**（同样适用于 Skill）：不确定需求时，让 Claude "Interview me until you could write the spec, then write it to SPEC.md"，然后**开一个新 session** 按 SPEC.md 来做；要给它一个返回 pass/fail 的检查，并要求它拿出证据（命令和输出、截图）；审查时对照 spec，并加一句 "skip style"，避免过度改动（[best-practices.md](https://code.claude.com/docs/en/best-practices.md)）。

**三家的共同点，值得借鉴**：① 先写 what/why，再定 how；② 计划按规模伸缩；③ 需求、设计、任务之间可以追溯（任务回指需求编号）；④ 每个阶段之间有人工 review 或自动 gate；⑤ 有一步专门检查"实现和 spec 是否收敛"。

### B2. "Contract/Schema first" 还是 "Data model first"？

**建议：Phase 0 两样都做，但都只做到"够用"。前端阶段以契约为准，DB 阶段以数据模型为准。**

- Spec Kit 的 plan 阶段本来就把 `data-model.md` 和 `contracts/` 放在一起产出，再按 "contracts first" 去写测试和实现。所以两者不是二选一，而是**先在纸面上把数据模型和契约一起定下来**。
- 对"先做前端"的人，**契约（TypeScript 类型或 Zod schema 加一份 fixture/mock 数据）是前端和后端之间的接缝**：前端拿 mock 开发，后端按同一个契约实现，最后把 mock 换成真接口。
- 数据模型只需要画到"实体、关系、谁拥有、谁能读写"这一层（这正是 BMAD 说的"会冲突的决定"）。字段细节可以晚点定，但**权限模型（谁能读写什么）必须在 Phase 0 写下来**，否则到 DB 阶段再加 RLS 会推翻前面的设计。

**什么时候让数据模型先行（或者直接 DB 先行）：**
1. **数据已经存在**：研究数据、CSV、旧系统要导入。这时先建 schema 并导入，前端基于真实数据做。
2. **DB 就是唯一的真相来源**：比如用 Supabase 时，用 `supabase gen types typescript` 从数据库 schema 生成 TS 类型（[generating-types.mdx](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/api/rest/generating-types.mdx)）。这种情况下"契约"是从 DB 派生出来的，等到 Phase 3 再定 schema 会导致前端类型大面积返工。
3. **多用户和权限是核心**（④-L4、社区）：RLS 决定了 API 长什么样。
4. **内容型（②）**：内容 schema（collection 或 JSON schema）就是全部的"后端"，应该最先定下来。

**什么时候让 backend 先行：**
- **+AI**：最大的不确定性在模型效果和成本，先写一个最小的 backend spike（一个 route，加 5–10 个评测样例）验证可行，再做 UI。
- **依赖第三方 API**：先验证 API 能拿到需要的数据（配额、CORS、鉴权）。

### B3. 推荐的阶段与 Gate（给 Skill 直接用）

| 阶段 | 产出 | 进入下一阶段前必须为真（Gate） |
|---|---|---|
| **P0 定义** | `SPEC.md`（目标、用户、页面列表、验收标准，可用 EARS 句式 "当…时，系统应…"）；`DATA-MODEL.md`（实体、关系、权限，一页以内）；`contracts/`（TS 类型或 Zod，加 fixture）；路由类别和持久化级别 | 用户逐条确认了验收标准；类别和级别定了；"不做什么"写下来了；CI 骨架（lint/typecheck/test/build）在 `main` 上是绿的 |
| **P1 前端** | 所有页面和组件，用 fixture 跑通；空、加载、错误状态；响应式 | 每个 PR 都有 Preview URL，用户在手机和电脑上点过并确认；关键流程有 e2e 冒烟测试（Playwright 用预装的 Chrome）；**契约冻结为 v1**（之后改契约必须走单独的 PR）；没有硬编码密钥 |
| **P2 后端** | API route / server action，按契约实现；auth；密钥放环境变量 | 契约测试通过（同一份 fixture 既喂前端也测后端）；Preview 和生产的环境变量都配好、已重新部署，并在 Preview 上实际调用验证过；错误处理和限流做了 |
| **P3 数据库** | migration 文件放在仓库里（`supabase/migrations` 等）；seed；RLS 策略加测试；类型重新生成 | 从零跑 migration 能重建；**Preview 不连生产库**（例如用 Supabase Branching：分支库从仓库里的 migration 建 schema，默认没有数据，PR 合并或关闭后自动删除，[branching.mdx](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/deployment/branching.mdx)）；RLS 用匿名用户和另一个用户各测一遍；有备份或恢复方案 |
| **P4 上线** | 域名、监控、README、数据导出 | 生产冒烟测试；回滚方法写下来了；用户知道账单在哪里看 |

**按类别裁剪**：① 只走 P0（轻量版）→ P1 → P4；② 是 P0（重点是内容 schema 加 CI 校验）→ P1 → P4；③ 是 P0 → P1（加纯逻辑单测）→ P4；④ 走全套；⑤ 是 P0 → **P2-spike** → P1 → P2 → P3 → P4。

---

## C. 纯 GitHub 远程工作流（AI agent 专用）

### C1. Claude Code on the web / 云端 session 的关键事实

| 事项 | 事实 | 来源 |
|---|---|---|
| 运行方式 | 每个 session 在 Anthropic 托管的一台全新 VM 里运行（Ubuntu 24.04 x86_64），clone 仓库，做完后 push 一个分支，你在里面看 diff、留行内评论、点 Create PR（也可以开 draft）。"Each task gets its own session and its own branch" | [web-quickstart](https://code.claude.com/docs/en/web-quickstart.md)，[cloud-environments](https://code.claude.com/docs/en/cloud-environments.md) |
| 分支命名 | 实际看到的是 `claude/<随机名>`，例如 `claude/quirky-euler` | [issue #53497](https://github.com/anthropics/claude-code/issues/53497) |
| 资源 | 约 4 vCPU、16 GB RAM、30 GB 磁盘；前台命令默认等 2 分钟，最长 10 分钟，超时后转到后台，最多再跑 30 分钟 | [cloud-environments](https://code.claude.com/docs/en/cloud-environments.md) |
| 预装工具 | Node 20/21/22（默认 22）、npm/yarn/pnpm/bun（bun 和代理有兼容问题）、Python/uv、Docker、PostgreSQL 16、Redis 7（装了但默认不启动）、Chrome for Testing（`CHROME_PATH`）、gh 等 | 同上 |
| 网络 | 三个级别：None / Limited（默认，包管理器加白名单）/ Full。GitHub 走单独的代理，不受白名单限制。白名单里**没有 vercel.com、supabase.com**，要在环境里手动加 | 同上 |
| 环境变量 | `.env` 格式，**用这个环境的人都能读到**，所以不要放密钥。改了之后，已有 session 要等 VM 恢复或重建才会读到新值 | 同上 |
| 密钥 | 用 **network secrets**：由代理在请求离开 VM 后再加上，密钥本身不进 VM。但 setup script 阶段拿不到 network secrets；npm、PyPI 这类公共源也永远拿不到 | 同上 |
| Setup script | 以 root 身份在 Claude 启动前运行；必须 exit 0；约 5 分钟内跑完才会被缓存成文件系统快照（大约 7 天过期，改了脚本或白名单也会重建）；脚本运行时环境变量还没设置 | 同上 |
| SessionStart hook | 写在仓库的 `.claude/settings.json` 里，每次 session 启动或恢复都会跑，本地和云端都跑；可以用 `CLAUDE_CODE_REMOTE=true` 判断只在云端执行；多仓库 session 和 project thread 里不会加载 | 同上 |
| 闲置和回收 | 闲置几分钟后 VM 暂停，文件保留；暂停后可能被回收，重开时会新建 VM，后台命令和子 agent 不会恢复 | [claude-code-on-the-web](https://code.claude.com/docs/en/claude-code-on-the-web.md) |
| GitHub 代理的限制 | 拒绝删除分支、拒绝推 tag；**不限制推到哪个分支**（要靠 branch protection 或 ruleset）；GraphQL 被拒，所以 `gh pr` 和 `gh issue` 不能用，要改用 `gh api repos/...` REST；只能访问挂到这个 session 上的仓库 | [cloud-environments](https://code.claude.com/docs/en/cloud-environments.md) |
| Auto-fix | 装了 Claude GitHub App 后可以开启：自动响应 CI 失败和 review 评论。但 **base 分支前进导致的冲突不会触发 webhook**，要手动让它 rebase | [claude-code-on-the-web](https://code.claude.com/docs/en/claude-code-on-the-web.md) |
| 什么会被带进 session | 仓库里的 `CLAUDE.md`、`.claude/skills|agents|commands|rules`、`.mcp.json`（单仓库时）会带进去；你本机的 `~/.claude/*` **不会** | [cloud-environments](https://code.claude.com/docs/en/cloud-environments.md) |

### C2. GitHub Codespaces（备选或补充）
- 云端开发容器，可以在浏览器、VS Code 或 gh 里使用；用 dev container 配置可复现；个人账户每月有免费额度（[what-are-codespaces.md](https://raw.githubusercontent.com/github/docs/main/content/codespaces/about-codespaces/what-are-codespaces.md)）。
- 默认闲置 30 分钟停止（可设 5–240 分钟），最长存活 12 小时（[timeout](https://raw.githubusercontent.com/github/docs/main/content/codespaces/setting-your-user-preferences/setting-your-timeout-period-for-github-codespaces.md)）；停止 30 天后自动删除，"irrespective of whether a codespace contains unpushed changes"（[auto-deletion](https://raw.githubusercontent.com/github/docs/main/content/codespaces/setting-your-user-preferences/configuring-automatic-deletion-of-your-codespaces.md)）。
- 对这位用户的定位：**不当主力**，只在需要亲自看一下、手动跑个命令时用。规则和云端 session 一样：没 push 的东西都不安全。

### C3. GitHub Actions 作为唯一的测试裁判
- CI 必须用 `npm ci`：它要求 lockfile 存在，"will exit with an error, instead of updating the package lock"，并且从不写 `package.json` 或 lockfile（[npm-ci.md](https://raw.githubusercontent.com/npm/cli/latest/docs/lib/content/commands/npm-ci.md)）。
- `actions/setup-node`：建议总是显式指定 Node 版本（`node-version-file: .nvmrc`），把 lockfile 提交进仓库，`cache: npm`；权限设成 `contents: read`（[setup-node README](https://raw.githubusercontent.com/actions/setup-node/main/README.md)）。
- 密钥：Actions secrets 不会自动传给 reusable workflow；没设置的 secret 引用会得到空字符串；Dependabot 触发的 workflow 拿不到 secrets（[use-secrets.md](https://raw.githubusercontent.com/github/docs/main/content/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets.md)）。
- 推荐把 **CI 命令和 agent 自检命令统一成一个**，比如 `npm run check`（validate + typecheck + lint + test + build）。本仓库 AGENTS.md 里已经是"CI 跑同样的命令"的做法。再在 CLAUDE.md 里写上这条命令，必要时加一个 Stop hook 强制执行（best-practices 给了 `tsc --noEmit … || exit 2` 的例子，[best-practices.md](https://code.claude.com/docs/en/best-practices.md)）。

### C4. Preview 部署（每个 PR 一个）
- **Vercel**【未核实，来自搜索摘要】：每次 push 到非生产分支都会生成 Preview 部署；环境变量按 Production / Preview / Development 分开配置，Preview 还可以按分支覆盖；**改了变量不会影响已有部署，必须重新部署**。Next.js 这边的官方文档也说明 `NEXT_PUBLIC_` 变量 "frozen with the value evaluated at build time"，所以改了要重新构建（[Next.js env](https://raw.githubusercontent.com/vercel/next.js/canary/docs/01-app/02-guides/environment-variables.mdx)，已核实）。
- **Cloudflare Pages**（已核实）：每个 PR 生成唯一的预览 URL，还有分支别名 `<branch>.<project>.pages.dev`（`fix/api` 会变成 `fix-api`）；**预览默认公开**，可以用 Access 策略限制；带 `X-Robots-Tag: noindex`；只对同仓库分支开的 PR 生效（[preview-deployments.mdx](https://raw.githubusercontent.com/cloudflare/cloudflare-docs/production/src/content/docs/pages/configuration/preview-deployments.mdx)）。
- 对 Skill 的含义：**Preview URL 就是这位用户的"本地运行"**。每个阶段 Gate 里的"用户确认"都应该在 Preview URL 上做。

### C5. 分支保护
- 可用的设置：要求 PR 和 review、要求 status check 通过（strict 模式还要求分支和 base 同步）、要求所有对话已解决、线性历史、锁定分支、禁止 force push 和删除（默认就禁止）（[about-protected-branches.md](https://raw.githubusercontent.com/github/docs/main/content/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches.md)）。Ruleset 可以叠加，也可以临时关闭，并且可以给特定 App 开 bypass（[about-rulesets.md](https://raw.githubusercontent.com/github/docs/main/content/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets.md)）。私有仓库在免费计划下能用到什么程度，这次没核实到。
- 一个人开发的建议：在 `main` 上**要求 CI 通过才能合并、禁止 force push**；不要求 review 人数（他就是唯一的 reviewer）。因为 GitHub 代理"不限制推到哪个分支"，这条保护是防止 agent 直接改 `main` 的唯一硬约束。（例外：本仓库 AGENTS.md 规定数据更新直接提交到 `main`，这时可以给这类提交保留 bypass，或者改成自动合并的 PR。）

### C6. AGENTS.md / CLAUDE.md 约定
- Claude Code 在**没有** CLAUDE.md 时会直接读 AGENTS.md；**两者都有时只读 CLAUDE.md**，除非 CLAUDE.md 里写了 `@AGENTS.md` 导入；读 AGENTS.md 需要 v2.1.277 及以上，有些 session 读不了，所以稳妥的做法是在 CLAUDE.md 里 `@AGENTS.md`（[memory.md](https://code.claude.com/docs/en/memory.md)）。
- 每个文件建议控制在 200 行以内；只写 Claude 从代码里推断不出来的东西：检查命令、容易误导的地方、仓库外做的决定、已经纠正过两次的错误。**"必须每次都执行"的规则放进 hook，不要放 CLAUDE.md**（[best-practices.md](https://code.claude.com/docs/en/best-practices.md)）。
- AGENTS.md 是一个开放格式，相当于"给 agent 看的 README"，典型内容是开发环境、测试指令、PR 规范（[agents.md README](https://raw.githubusercontent.com/agentsmd/agents.md/main/README.md)）。
- 云端 session 读不到 `~/.claude`，所以个人偏好可以用 setup script 写进 `~/.claude/CLAUDE.md`（[cloud-environments](https://code.claude.com/docs/en/cloud-environments.md)）。

### C7. 已知陷阱与对策

| # | 陷阱 | 证据 | 对策（写进 Skill） |
|---|---|---|---|
| 1 | **没 push 的工作丢失**：VM 被回收；push 卡住后 session 被回收（报告称约 50% 复现）；定时任务只 commit 不 push 却显示成功 | [#51579](https://github.com/anthropics/claude-code/issues/51579)（closed not planned、无官方修复）；[#53497](https://github.com/anthropics/claude-code/issues/53497)；回收说明见 [claude-code-on-the-web](https://code.claude.com/docs/en/claude-code-on-the-web.md) | 小步提交、**每完成一个任务就 push**；push 后用 `git ls-remote origin <branch>` 核对远端确实收到；定时任务的 prompt 里明确写 push |
| 2 | **push 中途 403**：GitHub App 没装，只授权了 OAuth | [#57009](https://github.com/anthropics/claude-code/issues/57009) | 开工前检查 github.com/settings/installations；修复后**开新 session**（凭据是容器启动时签发的）；**不要把 PAT 贴进聊天** |
| 3 | **Preview 缺环境变量**：变量只配在 Production；改了变量没重新部署；`NEXT_PUBLIC_*` 是构建时冻结的 | Next.js env 文档；Vercel【未核实】 | 维护一份 `.env.example`（只有键名）；P2 Gate 要求"配好变量 → 重新部署 → 在 Preview 上实际调用一次" |
| 4 | **云端 session 缺变量或密钥**：环境变量所有用户可读；setup script 阶段拿不到变量和 network secrets；改了之后已有 session 读不到新值 | [cloud-environments](https://code.claude.com/docs/en/cloud-environments.md) | API key 一律用 network secret；改完配置开新 session |
| 5 | **网络白名单挡住部署或数据服务**：vercel.com、supabase.com 都不在默认白名单（本次调研也被挡了） | 同上 + 本次实测 | Skill 在路由完成后列出需要的主机，让主 session 通过环境工具申请放行；部署交给 Vercel 的 Git 集成，agent 不需要访问 vercel.com |
| 6 | **CI 和本地（云端 VM）不一致**：Node 版本不同、`npm install` 偷偷改了 lockfile | [npm-ci.md](https://raw.githubusercontent.com/npm/cli/latest/docs/lib/content/commands/npm-ci.md)，[setup-node](https://raw.githubusercontent.com/actions/setup-node/main/README.md)；VM 默认 Node 22 | `.nvmrc` 加 `engines`；CI 用 `npm ci`；agent 本地也跑 `npm ci`；lockfile 的改动必须有对应的 package.json 改动 |
| 7 | **lockfile 冲突**：多个 session 各自装了依赖 | 推论 | 一个 PR 只做一件事；依赖变更单独开 PR；冲突时删掉 lockfile 冲突段，重新 `npm install`，再提交 |
| 8 | **并行 session 合并冲突**：每个 session 一个分支；base 前进后 auto-fix 不会察觉冲突 | [claude-code-on-the-web](https://code.claude.com/docs/en/claude-code-on-the-web.md) | 并行任务按目录或文件划分边界；共享的大 JSON 采用"只追加"或拆成多个文件；合并前让 session rebase 并重跑 CI；开启"strict status checks" |
| 9 | **大文件**：超过上限的文件会被拒绝推送；建议仓库小于 1 GB，最好不超过 5 GB；Pages 站点不超过 1 GB | [about-large-files](https://raw.githubusercontent.com/github/docs/main/content/repositories/working-with-files/managing-large-files/about-large-files-on-github.md)，[pages-limits](https://raw.githubusercontent.com/github/docs/main/content/pages/getting-started-with-github-pages/github-pages-limits.md) | 图片先压缩（WebP/AVIF）；视频和数据集放对象存储或 Releases；`.gitattributes` 和 LFS 慎用（Claude 的 bundle 上传会跳过 LFS 管理的未提交改动） |
| 10 | **`gh pr` 和 `gh issue` 在云端报 403**（GraphQL 被拒） | [cloud-environments](https://code.claude.com/docs/en/cloud-environments.md) | 用内置的 GitHub 工具或 `gh api repos/{owner}/{repo}/...` |
| 11 | **改 workflow 文件被拒**：`/web-setup` 的 token 缺 `workflow` scope | [web-quickstart](https://code.claude.com/docs/en/web-quickstart.md) | 用 GitHub App 方式连接，或者 `gh auth refresh -s workflow` |
| 12 | **Setup script 超时或失败导致 session 起不来** | [web-quickstart](https://code.claude.com/docs/en/web-quickstart.md) | 脚本控制在 5 分钟内，用 `|| true` 和 `set -x`；项目依赖放 SessionStart hook（带 hash 跳过） |
| 13 | **Preview 连上了生产数据库或暴露了数据**：Pages 预览默认公开 | [preview-deployments.mdx](https://raw.githubusercontent.com/cloudflare/cloudflare-docs/production/src/content/docs/pages/configuration/preview-deployments.mdx)，[branching.mdx](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/deployment/branching.mdx) | Preview 用独立的数据库分支和 seed；敏感预览加访问控制 |
| 14 | **RLS 漏开或密钥进了前端** | [RLS 文档](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/database/postgres/row-level-security.mdx) | P3 Gate 强制检查"每张表都开了 RLS"；CI 里 grep 禁止 `service_role` / `sk-` 这类字符串出现在客户端目录 |
| 15 | **"做完了"其实没做完** | [best-practices.md](https://code.claude.com/docs/en/best-practices.md) | 每个 PR 描述里必须有：跑了哪些命令和结果、Preview URL、截图；Stop hook 强制自检 |
| 16 | **Codespace 里没 push 的改动在 30 天后被删** | [auto-deletion](https://raw.githubusercontent.com/github/docs/main/content/codespaces/setting-your-user-preferences/configuring-automatic-deletion-of-your-codespaces.md) | 同第 1 条：只认远端 |

### C8. 给 Skill 的默认工作流（建议直接采用）

1. **开局（每个新项目一次）**：在 GitHub 上新建仓库（带 README）→ 安装 Claude GitHub App → 连接 Vercel Git 集成 → 云端环境放行需要的主机（例如 Supabase 项目域名）→ API key 放进 network secrets → 提交 `CLAUDE.md`（内容是 `@AGENTS.md` 加检查命令）、`.nvmrc`、`.env.example`、CI workflow（`npm ci && npm run check`）→ 给 `main` 开保护（要求 CI 通过、禁止 force push）。
2. **每个任务**：一个 session 对应一个分支、一个 PR、一件事；PR 标题带上阶段前缀（`P1:` / `P2:`…）；完成后 push 并核对远端；PR 描述附上检查输出和 Preview URL。
3. **每个阶段结束**：按 B3 的 Gate 列一份清单，让用户在 Preview 上勾选确认；没通过不进入下一阶段。
4. **并行**：只有在任务的文件边界不重叠时才并行；合并顺序是"先基础后上层"；每次合并后让其他 PR rebase。

---

## 参考来源（均已实际打开）

- Claude Code：[claude-code-on-the-web](https://code.claude.com/docs/en/claude-code-on-the-web.md) · [cloud-environments](https://code.claude.com/docs/en/cloud-environments.md) · [web-quickstart](https://code.claude.com/docs/en/web-quickstart.md) · [memory](https://code.claude.com/docs/en/memory.md) · [best-practices](https://code.claude.com/docs/en/best-practices.md)
- Claude Code issues：[#51579](https://github.com/anthropics/claude-code/issues/51579) · [#53497](https://github.com/anthropics/claude-code/issues/53497) · [#57009](https://github.com/anthropics/claude-code/issues/57009)
- Spec Kit：[README](https://raw.githubusercontent.com/github/spec-kit/main/README.md) · [spec-driven.md](https://raw.githubusercontent.com/github/spec-kit/main/spec-driven.md) · [quickstart.md](https://raw.githubusercontent.com/github/spec-kit/main/docs/quickstart.md)
- BMAD：[repo](https://github.com/bmad-code-org/BMAD-METHOD) · [docs/index.md](https://raw.githubusercontent.com/bmad-code-org/BMAD-METHOD/main/docs/index.md) · [choose-a-planning-path](https://raw.githubusercontent.com/bmad-code-org/BMAD-METHOD/main/docs/plan/choose-a-planning-path.md) · [design-ux-and-architecture](https://raw.githubusercontent.com/bmad-code-org/BMAD-METHOD/main/docs/plan/design-ux-and-architecture.md)
- Kiro：[repo README](https://github.com/kirodotdev/Kiro) · [requirements.md 示例](https://raw.githubusercontent.com/kirodotdev/Kiro/main/.kiro/specs/github-issue-automation/requirements.md) · [tasks.md 示例](https://raw.githubusercontent.com/kirodotdev/Kiro/main/.kiro/specs/github-issue-automation/tasks.md)
- 分类与渲染：[Astro why-astro](https://raw.githubusercontent.com/withastro/docs/main/src/content/docs/en/concepts/why-astro.mdx) · [Astro on-demand rendering](https://raw.githubusercontent.com/withastro/docs/main/src/content/docs/en/guides/on-demand-rendering.mdx) · [web.dev Rendering on the Web](https://raw.githubusercontent.com/GoogleChrome/web.dev/main/src/site/content/en/blog/rendering-on-the-web/index.md)
- GitHub Docs：[protected branches](https://raw.githubusercontent.com/github/docs/main/content/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches.md) · [rulesets](https://raw.githubusercontent.com/github/docs/main/content/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets.md) · [large files](https://raw.githubusercontent.com/github/docs/main/content/repositories/working-with-files/managing-large-files/about-large-files-on-github.md) · [Pages limits](https://raw.githubusercontent.com/github/docs/main/content/pages/getting-started-with-github-pages/github-pages-limits.md) · [Codespaces](https://raw.githubusercontent.com/github/docs/main/content/codespaces/about-codespaces/what-are-codespaces.md) · [Codespaces timeout](https://raw.githubusercontent.com/github/docs/main/content/codespaces/setting-your-user-preferences/setting-your-timeout-period-for-github-codespaces.md) · [Codespaces deletion](https://raw.githubusercontent.com/github/docs/main/content/codespaces/setting-your-user-preferences/configuring-automatic-deletion-of-your-codespaces.md) · [Actions secrets](https://raw.githubusercontent.com/github/docs/main/content/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets.md)
- 工具链：[npm ci](https://raw.githubusercontent.com/npm/cli/latest/docs/lib/content/commands/npm-ci.md) · [actions/setup-node](https://raw.githubusercontent.com/actions/setup-node/main/README.md) · [Next.js env vars](https://raw.githubusercontent.com/vercel/next.js/canary/docs/01-app/02-guides/environment-variables.mdx) · [AGENTS.md](https://raw.githubusercontent.com/agentsmd/agents.md/main/README.md)
- 数据与托管：[Supabase RLS](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/database/postgres/row-level-security.mdx) · [Supabase Branching](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/deployment/branching.mdx) · [Supabase gen types](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/api/rest/generating-types.mdx) · [Cloudflare D1](https://raw.githubusercontent.com/cloudflare/cloudflare-docs/production/src/content/docs/d1/index.mdx) · [Cloudflare Pages previews](https://raw.githubusercontent.com/cloudflare/cloudflare-docs/production/src/content/docs/pages/configuration/preview-deployments.mdx)
- **未能打开（网络白名单限制）**：vercel.com（全部 Vercel 文档）、kiro.dev、github.github.com/spec-kit。文中标【未核实】的内容来自搜索摘要。
