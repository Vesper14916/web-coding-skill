# Atlas 项目经验提炼：通用 Web Coding Skill 的基础材料

> 研究对象：`Personal-scientific-research-Atlas`（Next.js 15.5 + React 19.3 + zod 4 + Tailwind 4，Vercel 部署，全部由 AI 代理通过远程 GitHub 会话完成）。
> 基线：分支 `claude/sleepy-hypatia-mp74rf`，HEAD `57b6078`（2026-11-28），共 57 个提交，作者为 45 Claude / 11 用户（合并 PR）/ 1 Antigravity。
> 读过的材料：README、AGENTS.md、docs/*.md（含 audit-fix-list 和补丁 A–G）、docs/archive/*、design/explorations/*/rationale.md、eslint/package/tsconfig/vitest/next 配置、CI workflow、middleware、server/auth、server/storage、server/ai、core/contract、tests/ 下的关键文件，以及完整的 `git log --stat`。
> 全程只读，没有修改仓库。

---

## 1. 项目演化时间线

| 阶段 | 日期 | 提交 / PR | 做了什么 | 为什么转向 |
|---|---|---|---|---|
| **S0 规格先行** | 11-21 | `1064321` → `8149852`、`0b1b24d`、`715f04c` | 用户写了 762 行 v1.1 产品规格（README），其中有两轮外部评审结论、Stage 0–6 规划、目录草图（`features/`、`lib/contracts/`、`lib/mock/`）、多代理分工，以及“给下一个 Coding Agent 的首个任务：**你现在不要开发完整 Atlas**”。Claude 把旧的研究背景移到 `docs/research-context.md`，并写了 `stage-1-frontend-plan.md`：A/B 两套视觉方向、Mock Adapter、PR-1 到 PR-5 | 先把契约和用户旅程（30 秒内找到下一步）定下来，再写代码 |
| **S1 Stage 1 原型** | 11-21 至 11-24 | `8f4150b` PR-1 脚手架与 zod 契约；`274001a` PR-2 两套方向（`?direction=a\|b`）；`ecf372d` 读入真实材料（数字升级为 `verified_file`，带页码）；`7d3a86b` 重做成“实验记录本”；`ddffcfb` 内置 AI 导师（Gemini/DeepSeek，只用 fetch）；`a581df2` PR-3 Park 抽屉 | **用户认为 A 和 B 都不能用**，要求推倒重来，于是改成单一方向“实验记录本”。在“开始学”上，从“复制学习包给 ChatGPT”发展到内置 AI |
| **S2 数据进 Git、设计并行探索** | 11-25 上午 | `db5670f`（数据迁到 `data/atlas.json`，`npm run validate`，build 先校验，AGENTS.md 和 muse-protocol）；`fcda0f3` CI；`53ef2fb`/`1fd813b`/`183e89e` 三个代理并行做三个方向（broadsheet/metro/instrument）；`4f393f8` 用 CJK 字体重新截图；`70a0b3d` 实装 instrument；**PR #1 合并**（`7eeb302`） | **用户不在网页里打字**：由语音助手 Muse 直接改 JSON 并提交到 main，于是 JSON-in-git 成了数据库。设计从“按计划二选一”改为“三个代理并行出静态原型，用户挑一个” |
| **S3 分层与结构审计** | 11-25 | `e371770`/`39c4730`/`e598244` 设计 v2（浅色、做减法）和 v3（象牙色、三栏等宽）；`5834e94` 拆成 data/core/server/ui 四层并用 ESLint 强制（PR #2）；`1b8ad23` 把 lanes(0.5.0) 改成 focus(0.6.0)；`ada8e72` 结构审计修复：单次快照读取、`.strict()`、只追加检查、全站门禁、删除 Mock Adapter（PR #3） | 用户反馈“信息太多、不要黑底、喜欢 Anthropic 配色”。固定三个类别槽位只存在了几个小时，因为太僵硬。用 Opus 最高档做了结构审计，结论是删掉投机性的 Adapter 写方法 |
| **S4 新前端与双档 AI** | 11-25 至 11-26 | `9f9d011` PR-4 三栏、会动的读数、时间轨、`/api/pulse`（PR #4）；`49db7dd` 用户第一次直接提交 `data:`；`b5d69be` + `bbc52e2` DeepSeek/Gemini 双档、首包前失败自动换档（PR #6）；`7d0e146` Muse 首测后补协议（PR #7）；`3410ec9` 视觉打磨（PR #8） | 所有 PR 都复用同一个会话分支 `claude/sweet-bohr-iz5ni2`，因为会话只能推这一个分支。PR #5 不在历史里，可能被关闭了 |
| **S5 全栈交叉审计 B1–B6** | 11-27 | `4b18c02` 审计清单：81 项，P0–P3，补丁 A–G。B1 `6c829fc` 依赖和鉴权；B2 `e684286` AI 流式；B3 `70fe285` 契约、只追加和 ESLint；B6 `0c08901` 数据（单独的 `data:` 提交）；B5 由 worktree 代理 `adf9aa07…` 完成（`61f36d5` CI、`8137ff3` PNG 压缩、`029f31b` README 归档、`938d7a8`/`3c594fc` 文档），合并为 `e709a1d`；B4 由 worktree 代理 `a1e478cd…` 完成（`0d15b47` 前端稳定性与 WCAG），合并为 `a6d7151`；之后是同步文档的 `e6efee7`/`63d3490` 和补救修复 `68aac19`、`47b1cd5`；**PR #9 合并**（`2c776ab`） | B1–B3 按顺序在集成分支上做，因为改 lockfile 和契约会影响后面所有批次。B4 和 B5 互不重叠，交给两个 worktree 子代理并行。B6 改数据，要先经用户确认 |
| **S6 功能回撤** | 11-28 | `57b6078`（作者 Antigravity）：取消内嵌对话，删掉 `tutor-panel.tsx`（406 行）、`ai-history.test.ts` 等，共 −1209/+323；新增 `ui/ephemeral.ts`，退出网站即清缓存 | 前一天在 B2/B4 里花大力气加固的 TutorPanel（AbortController、防丢、截断历史），第二天整个删掉了。这说明还没验证需求的功能被提前加固了 |

**几次大转向的共同原因**：每次都是用户看到可运行的东西以后改主意（视觉 A/B → 记录本 → 仪器面板 v1/v2/v3；lanes → focus；内置导师 → 交接提示词）。真正稳定下来的是**数据契约、分层和门禁**，UI 和 AI 功能一直在变。

---

## 2. 可复用的架构模式

### 2.1 四层结构：data / core / server / ui，外加 app 路由
- **是什么**：`data/` 只放内容；`core/` 放契约和纯函数，不能依赖 Node、Next、React；`server/` 放存储、AI 和鉴权，入口文件都写 `import "server-only"`；`ui/` 放组件，只能依赖 `core/`；`app/` 是路由，负责把 server 拿到的数据交给 ui。依赖方向见 `docs/architecture.md`。
- **为什么有效**：AI 代理最常见的越界是在组件里直接 import 数据或后端代码。分层以后，换数据库只需要改 `server/storage/index.ts`，换设计只需要改 `ui/` 和 `globals.css`。设计换了 5 轮，契约和后端基本没受影响。
- **适用**：中小型 Next.js App Router 站点，比如个人工具、内容站、仪表盘、内部工具。
- **不适用**：纯静态营销页（太重）；大型 monorepo（应该拆成 package，用 TS project references 或 Nx 的边界）；后端很重的系统（server 层还要再细分）。

### 2.2 ESLint 强制分层边界（`eslint.config.mjs`）
- **是什么**：用 `no-restricted-imports` 的 patterns 给每层列出禁止的目录，同时拦 `@/x`、`@/x/*`、`**/x`、`**/x/*`，这样 `../server` 这种桶导入也会被拦住。core 额外禁止 `node:*`、全部 `builtinModules`（不带前缀的 `fs` 也算）、`next`、`react`、`server-only`。覆盖的扩展名是 `{ts,tsx,js,mjs,cjs}`。
- **为什么有效**：门禁由机器执行，代理违反了就过不了 lint，不需要靠人审查。
- **适用**：任何多层 TS 项目。
- **不适用**：边界需要按运行时（Edge/Node）区分时，lint 管不了运行时，还要配合 `server-only` 和单测。

### 2.3 数据契约：zod schema 是唯一权威
- **是什么**：`core/contract/schema.ts`。所有对象都 `.strict()`；字段说明写进 JSDoc；数据集级规则放在 `superRefine` 里（全局 id 唯一、引用存在、时间单调、业务不变量比如“blocking 问题未回答时不能有 confirmed 行动”）；带 `contract_version` 和变更记录（`docs/data-contracts.md` §6）。
- **为什么有效**：同一份 schema 同时服务构建期校验、API 入参校验（`core/api/ai.ts`）、sessionStorage 回读校验（`ui/park-store.ts`）和测试构造器。字段写错会直接失败，不会被悄悄丢掉。
- **适用**：有结构化内容或 API 的任何站点。
- **不适用**：数据形状由外部 CMS 或 DB 迁移管理时，schema 应该从那边生成，不要手写两份。

### 2.4 JSON-in-git 数据库 + 构建期校验
- **是什么**：一个 `data/atlas.json`（上限 512 KB，有测试检查），构建时打包进来（`server/storage/bundled-store.ts`），解析后 `deepFreeze`。`npm run build` 等于 `validate && next build`，校验失败 Vercel 就不上线，网站停在上一个好版本。存储接口抽象成 `AtlasStore.read(): Snapshot{data, version}`，页面只通过 `getSnapshot()`（用 `react.cache` 包一层）读数据，一次渲染读一次。
- **为什么有效**：零运维、有版本历史、任何能 git commit 的 AI（比如语音助手）都能当“写入端”，PR 和 diff 天然可以审计。
- **适用**：单人或少数人写、读多写少、数据量在 MB 级以下的站点，比如个人仪表盘、文档站、作品集、配置驱动的站点。
- **不适用**：高频写入、多用户并发写、需要查询或索引、有隐私数据的场景。另外数据更新必须重新部署（约 1 分钟）；换成运行时存储时要改成动态渲染或 ISR，并调用 `revalidatePath`（`server/storage/index.ts` 的注释写了这一点）。

### 2.5 只追加校验（append-only guard）
- **是什么**：`core/contract/append-only.ts` 用纯函数比较前后两版的原始 JSON。比较前先 canonical 化（键排序，所以字段顺序不影响结果）；按 id 建索引，报告删除、缺 id、重复 id；每个集合配一份字段白名单（`NOTHING`、`only(...)`、`except(...)`）。`tests/append-only.test.ts` 按下面的顺序找基线：`ATLAS_BASE_REF`（显式给出但提交不存在时直接失败）→ `VERCEL_GIT_PREVIOUS_SHA` → 数据文件有未提交改动时用 `HEAD` → `HEAD~1`。另外还检查“解析后写回与原文件逐字一致”。
- **为什么有效**：AI 写入者最大的风险是“顺手改写历史”。字段级白名单让“只能改状态、不能改正文”这类规则可以被机器执行，而且本地、CI、Vercel 三个地方都会跑。
- **适用**：审计日志、实验记录、变更历史、任何不该被篡改的记录型数据。
- **不适用**：本来就需要编辑和删除的 CRUD 数据（应该改成软删除加修订记录）。

### 2.6 门禁鉴权（单用户访问码）
- **是什么**：`middleware.ts` 拦截全站，页面跳 `/login`，API 返回 401；放行的只有 `/login`、`/api/login`、`/api/logout`，没有未使用的豁免。cookie 的值是 `exp.HMAC-SHA256`，有服务端过期时间，换访问码或 `ATLAS_GATE_SECRET` 后旧 cookie 全部失效，属性是 HttpOnly + SameSite=Lax + 按需 Secure。`server/auth/gate.ts` **只用 Web Crypto**，因为 Edge 和 Node 都会导入它。路由内部再用 `requireGate` 核一次（纵深防御）。写请求先做 `verifySameOrigin`（Origin、Sec-Fetch-Site、拒绝 `"null"`），`/api/ai` 只接受 JSON。顺序固定为：同源 → 限流 → 比对，猜错也计数。访问码统一用 `readAccessCode()` 去掉首尾空白。另外有 `safeNext` 防开放重定向、`sameSecret` 先哈希再 `timingSafeEqual`、`clientIp` 优先取 `x-vercel-forwarded-for`，再取 XFF 最右一跳。
- **为什么有效**：个人站不需要账号系统，但必须防爬取、防 CSRF、防暴力猜码。
- **适用**：个人或小团队的私有站、预览站、内部工具。
- **不适用**：多用户或有角色权限的场景，应该用 Auth.js、Clerk 等。另外内存限流只在单个实例内有效，多实例要换 Upstash 或 KV。

### 2.7 其他值得复用的小模式
- **安全响应头**（`next.config.ts`）：`poweredByHeader:false`、nosniff、`X-Frame-Options: DENY`、Referrer-Policy、Permissions-Policy；**只在生产环境**加 CSP 和 HSTS（开发模式的 HMR 要用 eval）。另有 `robots: noindex` 加 `robots.txt Disallow`。
- **AI 调用层**：只用 fetch、不引 SDK（`server/ai/providers.ts`）。请求构造和 SSE 解析都是纯函数，方便测试。双档 + `primeStream`：拿到首段非空白文本才认定用这个模型，否则换档。总预算比 `maxDuration` 少 10 秒。错误信息用 `redactSecrets` 脱敏。`?check=models` 用于部署后核对模型 ID。AI 的产出一律标成 `pending_verification`。
- **来源等级（provenance level）作为一等字段**：`verified_file`/`user_reported`/`pending_verification` 等，UI 强制显示，推断和事实在视觉上分开。这个思路适合任何“AI 生成内容 + 人工事实”混在一起的站点。
- **测试数据两层**：冻结的真实快照（`tests/fixture.ts`），内容断言不依赖会变的生产数据；再加类型安全的构造器（`tests/edge-fixture.ts` 的 `makeXxx`），专门覆盖边界分支。

---

## 3. 可复用的工作流模式

1. **AGENTS.md 双入口**：分成“更新数据”（只改一个文件、等级规则、提交前缀 `data:`、直接推 main）和“改代码”（阅读顺序、分层、改字段要同步更新哪 4 处、门禁命令）两节。每类代理只读自己那一节，详细规则放在被引用的文档（`docs/muse-protocol.md`）里，AGENTS.md 只是精简版。
2. **提交前的门禁命令只有一条**：`npm run validate && npm run typecheck && npm run lint && npm test && npm run build`，`build` 里又包含了 validate。只改数据的写入者跑 `validate` 就够了。
3. **CI 跑和本地完全相同的命令**（`.github/workflows/validate-data.yml`）：`permissions: contents: read`；按 PR 或分支设 concurrency，默认分支不取消；`timeout-minutes: 15`；`fetch-depth: 0` + `persist-credentials: false`；有一步专门计算 `ATLAS_BASE_REF`（PR 用 base sha，push 用 before sha，强推后取不到就 fetch，新分支用 merge-base，都没有就留空回退），并且只写本地确实存在的提交；构建不需要任何真实密钥，AI 默认关闭，没设访问码时门禁不拦截。无法在本地跑命令的 AI 以 CI 结果为准。
4. **审计 → 清单 → 批次化修复**：`docs/audit-fix-list.md` 是工作台账，81 项按 P0–P3 和维度（FE/BE/CF/DF/TD）编号，每项有位置、批次和补丁列，修完勾选并写提交号。批次按依赖排序：依赖和鉴权 → AI 和存储 → 契约和 lint → 前端 → CI 和文档 → 数据。代码批次必须保证 `git diff data/atlas.json` 为空；数据批次单独提交，并且要先经用户确认。
5. **质检补丁（A–G）**：在审计清单上再做一轮“勘误审查”，把执行细节写死，比如具体的正则、函数签名、禁用的 API、要保持的字符串前缀。另外附一份**行号勘误**，注明审计引用的行号有 +1 偏差。
6. **红线规则**：写在清单头部，必须遵守的不变量，例如：被数据引用的文档路径不能动；`gate.ts` 只用 Web Crypto；非空校验只用 `.refine`，不用 `.trim()`；`tsconfig` 的 exclude 不加 `.next`。
7. **worktree 并行子代理**：互不重叠的批次（B4 前端、B5 CI/文档）各开一个 `worktree-agent-*` 分支，主代理按顺序 merge 进集成分支 `claude/wonderful-fermi-1ce38y`，**合并后马上补一次文档同步提交**（`63d3490`、`e6efee7`），最后只开一个 PR #9。
8. **会话分支复用**：远程会话只能推一个指定分支，所以 PR #2–#8 都来自 `claude/sweet-bohr-iz5ni2`，合并一个再开下一个。用户的“长期合并授权”写进决策日志，前提是门禁全部通过。
9. **数据写入者的推送冲突协议**：推送被拒时重新拉取，在最新版本上**重放追加**，再校验、再推送；不强推，不覆盖别人的改动。
10. **文档归档规则**：过时的文档原样移到 `docs/archive/`，顶部加横幅（归档日期、为什么归档、现行替代链接），并有 `docs/archive/README.md` 索引。如果原路径被数据引用，就保留原路径，把内容改写为现行总览（例如根 README）。AGENTS.md 明确写“不要按 archive 开发”。
11. **决策日志**放在 README：日期 | 决定 | 现状（有效 / 已取代 / 部分取代 / 待定），被取代的条目不删，只标状态。
12. **design explorations**：每个方向一个目录，放静态 `index.html`（用真实数据）、桌面和手机的全页截图加首屏截图，以及 `rationale.md`（概念、为什么适合、手机和电脑布局、Token）。多个代理并行出方向，用户挑选后再实装。用户反馈写进下一轮 rationale 的开头。这些目录被 tsconfig 和 ESLint 排除，不参与构建，截图要先无损压缩。
13. **提交规范**：前缀用 `fix(auth)`、`fix(ai)`、`fix(contract)`、`fix(ui)`、`ci:`、`docs:`、`chore:`、`data:`、`refactor(ai)`；提交正文逐条写“问题 ID + 改了什么 + 为什么”；修复类提交说明“修复前失败、修复后通过”的回归测试。

---

## 4. 避坑清单（按类别）

格式：**坑** → 症状 → 根因 → ✅ 预防规则（可以直接放进 skill 的 checklist）

### 4.1 前端

1. **sessionStorage 只做浅校验**（FE-01，`0d15b47`）→ 存储里有坏数据时，挂在根布局的 `ParkProvider` 让整站白屏 → 回读的 JSON 只检查了顶层 → ✅ 从 localStorage 或 sessionStorage 回读的数据要用同一份 zod schema 逐项 `safeParse`，任何一处不对就整份丢弃；根布局里的 Provider 不能因为坏数据抛错。
2. **同一状态多处渲染时撕裂**（FE-02）→ 网页 Park 保存后，“回来先做”、FreshCard、TimeTrack 显示的内容不一致 → 各组件各自读服务端 props，没有合并客户端状态 → ✅ 同一份状态只有一个 Provider 来源，所有显示它的组件都从这里取。
3. **流式请求不可中断**（FE-03）→ 断流时已生成的内容被清空，也没有停止按钮 → 没用 AbortController，TextDecoder 末尾没有冲刷 → ✅ 每个流式 fetch 都配 AbortController 和停止按钮；中断时保留已收到的内容；结束时调用 `decoder.decode()` 冲刷。
4. **切标签或点遮罩会卸载面板，丢掉对话**（FE-04）→ ✅ 有未保存内容的面板，关闭、点遮罩、按 Esc 都要先确认，并注册 `beforeunload`；标签页用“全部挂载 + hidden”，不要条件渲染。
5. **两个 `<dialog>` 的 Top-Layer 盖住了 Toast**；旧草稿覆盖了 AI 预填；保存时有竞态（FE-05）→ ✅ 同一时间只开一个 modal dialog；预填数据的优先级要写清楚；保存中禁止关闭；组件卸载后不再回调。
6. **React Strict Mode 重放 effect 导致卡死**（`47b1cd5`）→ `next dev` 下保存后一直停在“保存中…”，生产环境正常 → `goneRef` 只在 cleanup 里置 true，setup 时没有复位 → ✅ 用 ref 做卸载标记时，effect 的 setup 开头要复位；组件测试要包一层 `<StrictMode>`。
7. **WCAG 对比度不够**（FE-06，14 组，最低 2.86:1）→ ✅ 每个颜色 token 都按 AA（正文 4.5:1）校验，徽章文字和底色要成对检查；改设计时重新跑一遍对比度。
8. **数字解析太宽松**（FE-07）→ `numericOf(",") === 0`、`"1.2.3"` 被当成数字、`1e-3` 反而被拒绝 → ✅ 显示层的数字解析用严格正则（允许千分位和科学计数法），每个结果都过一次 `Number.isFinite`。
9. **缺 `not-found` / `error` / `global-error`**（FE-08）→ ✅ App Router 项目第一天就加上这三个文件。
10. **`dynamicParams = false` 和以后的动态存储冲突**（FE-09）→ 新 id 直接 404 → ✅ 除非确定数据集永远不变，否则不要设 `dynamicParams = false`。
11. **1Hz 时钟让整棵组件树每秒重渲染**；跨夏令时日期错位（FE-12）→ ✅ 实时时钟单独做成一个小组件（`LiveClock`）；日期按本地日历构造，不要用“加 86400000 毫秒”。
12. **热区小于 24px；tooltip 移开后不消失、没有 Esc；断点 640 和 860 混用**（FE-13）→ ✅ 交互热区至少 24px；tooltip 要支持悬停、移开即隐藏、Esc 关闭，并设 `aria-describedby`；全站只用一个断点常量。
13. **tablist 缺 ARIA**（FE-14）→ ✅ tabs 要有 `aria-controls`、`role=tabpanel`、漫游 tabIndex 和方向键；轮播下标要夹紧在有效范围内。
14. **焦点环被全局去掉；Ctrl+Enter 没有 preventDefault；输入法组字时误提交；标题跳级**（FE-15）→ ✅ 只对鼠标焦点去掉 outline（`:focus-visible`）；加“跳到主内容”链接；处理快捷键时检查 `e.isComposing`；标题层级按 h1→h2→h3。
15. **动画不遵守 `prefers-reduced-motion`**（FE-16）→ ✅ 所有动效（包括打字点和滚动）都要有 reduced-motion 分支，并保证最终值照常显示。
16. **轮询组件不跟随新 props；重复弹提示；请求不能中止**（FE-18）→ ✅ 轮询要防重入、配 AbortController；`relativeTime` 要处理无效时间和未来时间。
17. **内联样式、`!important`、未定义的类名残留**（FE-19）→ ✅ 样式只走设计 token 和组件类；lint 或审查时搜一下 `style=` 和 `!important`。
18. **汉字进了字母滚轮，导致抖动**（FE-20）→ ✅ 做字符动画前先判断字符集，CJK 字符不进 ASCII 滚轮。
19. **headless 截图没有 CJK 字体**（`4f393f8` 重拍）→ 设计截图里中文显示成方块 → ✅ 截图环境要先装 Noto CJK 字体，并检查首屏截图。
20. **长回答回传后超过契约上限**（`68aac19`）→ 下一轮请求 400 → 模型回答作为历史发回时，超过了每条 4000 字的限制 → ✅ 客户端发请求前按契约上限裁剪历史（保留首尾、不劈开代理对、首条必须是 user），并提示用户裁掉了多少。

### 4.2 后端与 AI

21. **`maxDuration` 小于主备超时之和**（BE-07；`bbc52e2` 自称“留有余量”，实际 85+55 > 120）→ 备用档还没跑完函数就被杀掉 → ✅ 所有重试和换档共享一个总时间预算，预算等于 `maxDuration − 10s`；剩余时间低于下限就不再尝试；写一个测试断言预算小于 `maxDuration`。
22. **函数区域不对**（BE-07）→ Gemini 拒绝来自香港等地区的请求 → ✅ 调用有地区限制的模型 API 时，显式设置 `preferredRegion`（例如 `iad1`）。
23. **思考 token 吃光输出上限**（BE-08）→ Gemini 3 返回 200，但回答是空的，最后变成 502 → ✅ 思考模型的 `maxOutputTokens` 至少给 4096；空回答要当作失败处理并换档。
24. **忽略 `req.signal`**（BE-09）→ 浏览器断开后仍在计费，还可能调用备用档 → ✅ 把 `req.signal` 一路传给上游 fetch（`AbortSignal.any`）；每次换档前检查 `aborted`。
25. **HTTP 200 之后才出错**（`bbc52e2`）→ 首包前超时或空回答时绕过了容灾 → ✅ 等到首段非空白文本才认定用这个模型（`primeStream`），首段计时从发请求那一刻算起。
26. **纯空白首包被当成正常回答；Gemini 要求角色交替**（BE-10）→ ✅ 首包用 `trim()` 判断是否为空；Gemini 的 contents 要合并相邻的同角色消息，并保证第一条是 user。
27. **SSE 解析不规范**（BE-11 + 补丁 F）→ 漏掉多行 `data:`、裸 `\r`，`\r\n` 跨 chunk 时误判，末尾 `decode()` 遗漏，截断、安全拦截、错误帧被吞掉 → ✅ 按 WHATWG 规范解析 SSE：先累积 buffer 再拆行；结尾孤立的 `\r` 留到下一块；流结束时冲刷 decoder；出字前遇到错误帧就换档，出字后在末尾加一行说明。
28. **提示词里写死状态**（BE-12）→ “目前在 C1W4”过时；`.slice(0,6)` 丢掉最新的事实；行首 `#` 能伪造章节 → ✅ 提示词全部从数据生成；取“最新 N 条”而不是“前 N 条”；用户内容嵌进提示词前要转义标题符号和分隔符。
29. **请求体没有上限；用贪婪正则抽 JSON；响应头里有非 ASCII**（BE-14）→ 写入非 Latin1 响应头会让 Node 崩溃 → ✅ 先查 content-length，再查实际字节数；模型输出里的 JSON 用平衡括号扫描，再 `safeParse`；响应头值过滤成可打印 ASCII。
30. **配置拼错时静默回退；错误信息未脱敏**（BE-15）→ ✅ 配置解析失败要返回 warnings，并通过诊断端点暴露；所有返回给客户端的上游错误都要经过 `redactSecrets`，并把 key 本身替换掉。
31. **共享快照可以被就地修改**（BE-16）→ ✅ 跨请求共享的模块级数据要 `deepFreeze`；所有服务端模块都 `import "server-only"`，包括 store 和 gate。
32. **契约先 trim 后限长；`.strict()` 缺失**（CF-07）→ ✅ API 入参 schema 也要 `.strict()`；先限长再裁剪；每个文本字段都要有上限。
33. **投机性抽象**（`ada8e72` 删掉 Mock Adapter 写方法，`57b6078` 删掉 1209 行导师功能）→ 加固了一整天的功能第二天被整个删掉 → ✅ 功能经用户实际使用验证前，只做最小实现，不做深度加固；接口不为“以后可能”预留写方法。

### 4.3 安全鉴权

34. **开放重定向**（BE-01，P0）→ `/\evil.com`、`/\t/evil.com` 被浏览器规范化成 `//evil.com` → ✅ `next` 参数要拒绝反斜杠和控制字符，再用固定 base 做 `new URL` 解析，确认 origin 没变；用 `it.each` 测一组攻击输入。
35. **环境变量读取不一致**（BE-02，P0）→ middleware 读原值，AI 配置做了 trim，结果首尾有空白时永远无法登录，或 AI 全部返回 401 → ✅ 每个秘密变量只有一个读取函数，统一 trim，纯空白等于未设置；其他地方禁止直接读 `process.env.X`。
36. **限流可以绕过、内存会泄漏**（BE-03）→ 取 XFF 第一跳可以被伪造；Map 永不淘汰 → ✅ IP 优先取平台头（`x-vercel-forwarded-for`），否则取 XFF 最右一跳；限流 Map 要定期清理并设 MAX_KEYS 上限；文档注明内存限流只在单实例内有效。
37. **CSRF**（BE-04 + 补丁 D）→ `text/plain` 的跨站 POST 能打到 `/api/ai`；登录没有同源校验；没有 logout → ✅ 所有写请求都校验 Origin（`try new URL(origin).host catch → 403`，拒绝 `"null"` 和空 host，不能抛 500）和 Sec-Fetch-Site；JSON API 检查 `Content-Type: application/json`，否则返回 415；提供 logout。
38. **弱 cookie**（BE-05 + 补丁 E）→ 静态无盐 SHA-256、服务端不校验过期、非常量时间比较、比较会泄露长度、经反向代理后丢失 Secure → ✅ cookie 用 `exp.HMAC`，先用正则校验格式（旧格式视为无效，不抛错），再检查 `Number.isSafeInteger(exp)` 和是否过期；Edge 可用的代码禁止用 `Buffer` 和 `Uint8Array.fromHex`；比较秘密时先哈希再 `timingSafeEqual`；Secure 根据 `x-forwarded-proto` 判断。
39. **middleware 豁免了一个不存在的路由**（BE-06）→ `/api/cron/*` 豁免是潜在的后门 → ✅ middleware 只放行实际存在的登录类路由；每个 API 路由内部再核一次登录（纵深防御）。
40. **缺安全头；鉴权响应被缓存**（BE-13）→ 暴露 X-Powered-By，流式响应缺 `x-accel-buffering` → ✅ `next.config` 关闭 poweredBy，加安全头；CSP 和 HSTS 只在生产环境加；鉴权和 API 响应都加 `cache-control: no-store`。
41. **敏感内容嵌在页面 HTML 里**（`ada8e72`）→ ✅ 研究内容和提示词点击时才从受保护的 API 取，不在 SSR HTML 里内联；全站 `noindex` + `robots.txt`。
42. **密钥扫描正则漏报或误报**（TD-03 + 补丁 C）→ 漏掉 `sk-proj-`、`sk-ant-`、`github_pat_`、`gho_`；`ask-*`、`mask-*` 被误报 → ✅ 数据文件的密钥扫描用带前置边界的正则 `(?<![A-Za-z0-9])(sk-(?:proj-|svcacct-|ant-)?…|AIza…|gh[pousr]_…|github_pat_…|xox[baprs]-…)`；如果设置了访问码，还要检查数据里没出现它。
43. **依赖漏洞**（T0-1、T0-6 + 补丁 A）→ `npm audit` 报了 6 项（zod High、postcss High、vitest 链 Critical） → ✅ 每批修复都要求 `npm audit` 为 0；嵌套依赖用 `overrides` 修；升级 vitest 5 时一起把 `@types/node` 升到 ^22，并设 `engines.node >=22.12.0`，否则会 ERESOLVE；升级 zod 主版本后要验证数据写回仍然逐字一致。

### 4.4 数据契约

44. **只追加检查只看 id**（CF-01）→ 可以原地篡改正文 → ✅ 只追加检查要做到字段级白名单，历史类记录整条不可变。
45. **只追加检查对键序敏感；遇到 null 元素就崩溃**（CF-10）→ ✅ 比较前先 canonical JSON；对新版本报告缺 id、重复 id、非数组，不要抛错。
46. **“已核实”等级可以白拿**（CF-02）→ `source_ids` 为空也能得到 CAL 标记 → ✅ 高信任等级必须在 schema 里引用同样高等级的来源，并带定位信息；建议类记录禁止使用高信任等级。
47. **id 重复；部分集合没纳入全局唯一检查**（CF-03）→ ✅ 所有带 id 的集合共用一个命名空间，在 `superRefine` 里检查；引用数组内部不能重复。
48. **业务规则只写在文档里**（CF-04 + 补丁 B）→ “blocking 问题未回答时不能有已确认行动”没有执行 → ✅ 文档里的每条不变量都要落到 schema、derive 或测试里；派生函数加重载时，要防 `.map(fn)` 把 index 当成第二个参数（用 `Array.isArray` 兜底）。
49. **纯空白字符串绕过非空校验；`answer: ""` 和 `null` 两种状态并存**（CF-06）→ ✅ 非空文本用 `.refine(s => s.trim().length > 0)`；**禁止用 `.trim()` transform 改写原文**，否则写回就不再逐字一致；“未填”只用 `null` 一种表示。
50. **截断时劈开代理对；`Date.parse` 返回 NaN**（CF-08、CF-12）→ ✅ 截断按码点（`Array.from`）进行；所有时间排序都要防 NaN；时间单调性写进 schema。
51. **契约频繁改动**（0.5.0 lanes 只存在了几个小时，就被 0.6.0 focus 取代）→ ✅ UI 布局相关的约束不要写成固定槽位，用“有上限的列表 + 标签”；契约变更要提升版本，并在变更记录里写原因。
52. **测试依赖会变的生产数据**（`db5670f`、TD-06、TD-07）→ 数据写入者一提交，内容测试就挂；fixture 和生产数据 99% 重复 → ✅ 内容断言用冻结的快照；边界分支用类型安全的构造器；生产数据只跑“永远成立”的规则测试。
53. **口述进度挂上了旧来源；单元切换时四处矛盾**（DF-01、DF-06）→ ✅ 状态切换要有“检查清单”，写清楚同一次提交里要同时改哪几处；没有来源的新信息 `source_ids` 填 `[]`，不要为了“有来源”挂一份记录旧状态的文件。

### 4.5 CI 与测试

54. **只追加检查在本地和 Vercel 被跳过；非法 SHA 被 `catch { return; }` 吞掉，结果假通过**（TD-01，P0）→ ✅ 显式给出的基线如果不存在，测试必须失败；没给时按顺序回退（平台 previous sha → 有未提交改动时用 HEAD → HEAD~1）；禁止裸 `catch { return }` 跳过断言。
55. **CI 不跑 typecheck 和 build**（TD-09）→ ✅ CI 的步骤和本地门禁命令完全相同，按顺序列出，每步单独命名。
56. **CI 缺加固**（TD-10）→ ✅ `permissions: contents: read`；设 concurrency，默认分支不取消；设 `timeout-minutes`；需要历史时用 `fetch-depth: 0`；`persist-credentials: false`；基线计算要处理 PR、push、强推和新分支四种情况。
57. **契约测试失败时其他测试假通过**（TD-03）→ ✅ 二级规则测试要直接读原始数据，不能依赖解析成功，契约失败时也要给出结论。
58. **测试缺负例；测试锁死了旧行为**（TD-04）→ ✅ 每个 schema 至少有一组负例（多余字段、空白、越界）；发现测试在断言一个 bug 时，先改测试。
59. **Vitest 不收 `.tsx`，也没开 unstub/restore**（TD-05）→ ✅ `include: tests/**/*.test.{ts,tsx}`；组件测试在文件头写 `// @vitest-environment happy-dom`；开启 `unstubEnvs`、`unstubGlobals`、`restoreMocks`；在 vitest 里把 `server-only` 别名成空模块；配置文件用 `.mts`。
60. **路由测试用假 IP 规避限流**（TD-06）→ ✅ 限流模块导出 `resetRateLimits()`，在 beforeEach 里调用；不要靠伪造请求头绕过。
61. **middleware、auth 和路由的测试覆盖为 0**（TD-02）→ ✅ 直接 import `middleware` 和路由的 `GET/POST`，用 `NextRequest` 写单测，覆盖 401、403、415、429 和重定向。
62. **目录没排除干净**（TD-12）→ `.agents`、`coverage`、`design` 进了 lint 和 tsc → ✅ 代理工作目录、覆盖率和设计稿都要在 `.gitignore`、tsconfig exclude、ESLint ignores 三处同时排除，但 **tsconfig 不要排除 `.next`**（Next 的类型要用）。

### 4.6 部署（Vercel）

63. **坏数据上线**（`db5670f`）→ ✅ `build` 脚本先跑数据校验，校验失败 Vercel 就不上线，旧版本继续服务。
64. **静态快照不更新**（architecture.md）→ 数据随构建打包，`/api/pulse` 要等重新部署后才变 → ✅ 文档要写明“改数据需要重新部署”；换成运行时存储时，改为动态渲染或 ISR，写入后调用 `revalidatePath("/", "layout")` 或 `revalidateTag`。
65. **大文件进仓库**（TD-11，16 MB PNG）→ 每次部署和克隆都变慢，压缩后旧版本仍留在历史里 → ✅ 截图先无损压缩（`oxipng -o 6 --strip safe`），单张不超过 300 KB，能用 webp 就用 webp；原始数据、权重和 PDF 永远不进 git，只记路径和 sha256；不用 Git LFS（Vercel 要另外开启并消耗带宽）。
66. **平台限制靠猜**（ai-architecture.md）→ Hobby 套餐的 Cron 每天只能跑一次，且只保证在那个小时内某个时刻触发；部署保护可能不覆盖正式域名 → ✅ 依赖平台能力之前先查官方文档并实测，查不到的标“未核实”；不要只靠部署保护做鉴权。
67. **密钥给了预览环境**（architecture.md）→ ✅ 有写权限的 token（例如 `GITHUB_TOKEN`）只配在 Production 环境；在 Vercel 里勾选 Sensitive；`.env.example` 只写变量名，并注明本地和 CI 都不需要填。
68. **默认模型 ID 过时**（`b5d69be`）→ ✅ 模型 ID 放在环境变量里，不写死；提供 `?check=models` 诊断端点，部署后核对。

### 4.7 远程 GitHub 工作流

69. **会话只能推一个分支**（stage-1 plan §6.2）→ ✅ 开始时先确认可以推哪个分支；合并一个 PR 再开下一个，不要在同一分支上并行开多个 PR。
70. **代码批次里混入数据改动**（审计规则）→ ✅ 代码提交里 `git diff <数据文件>` 必须为空；数据提交单独做，用 `data:` 前缀，并且要先经用户确认。
71. **并行代理后文档漂移**（`63d3490`、`e6efee7`；`57b6078` 之后 `docs/design-system.md` 仍引用已删除的 `tutor-panel.tsx`，`core/contract/schema.ts` 头注释仍提到 Mock Adapter）→ ✅ 每次合并子代理分支或删除文件后，都 `grep` 一遍被删除的文件名和符号，同步更新文档；门禁里可以加一项“文档中引用的路径必须存在”的检查。
72. **审计报告本身有误**（行号 +1 偏差；`bbc52e2` 的提交信息声称预算有余量，其实不够）→ ✅ 执行审计项之前先打开代码抽查，确认问题存在（清单里标“已抽查确认代码”）；提交信息里的数值结论要有测试支撑。
73. **数据写入者推送被拒**（muse-protocol §0.6）→ ✅ 推送冲突时 pull，在最新版本上重放追加，再校验、再推送；永远不强推。
74. **第三方代理的提交缺少规范**（`57b6078` 作者是 Antigravity，没有 Co-Authored-By，没有同步 design-system 文档）→ ✅ 多种 AI 工具共用一个仓库时，AGENTS.md 是唯一的约定入口，每个工具都必须先读它；CI 是最后一道防线。
75. **用户授权口头化**→ ✅ 长期授权（比如“可以自行合并 PR”）要写进决策日志，并附前提条件（门禁全部通过）。
76. **首次接入新的写入者直接写 main**→ ✅ 新写入者的第一次写入走 PR，由人或主代理按书面标准检查；通过后再放开直推，测试 prompt 归档。

### 4.8 文档

77. **过时规格误导代理**（TD-13）→ 根 README 是 762 行的 v1.1 规格，里面写着“不要开发完整 Atlas” → ✅ 根 README 只放现行总览（定位、非目标、结构、命令、文档导航、决策日志）；过时的规格移到 archive，加横幅，AGENTS.md 明确写“不要按 archive 开发”。
78. **被数据引用的路径不能动**（红线）→ ✅ 文档如果被数据或外部系统按路径引用，禁止移动或删除；改内容时，在原路径写现行版本，旧文本归档。
79. **文档内部矛盾**（TD-16：muse-protocol 第 34 行和第 72 行等级不一致）→ ✅ 同一条规则只在一个地方定义，其他地方链接过去；精简版（AGENTS.md）和完整版要逐条对照。
80. **文档指示原始数据进 Git**（TD-14）→ ✅ 数据目录的 README 要写明能放什么（体积上限）、不能放什么。
81. **文档落后于代码**（TD-17 到 TD-19、TD-22）→ ✅ 改字段时同时改 4 处：schema、契约文档、数据、测试；每个文档头部写“权威定义在 X，冲突时以代码为准”；规划中的文档加“草案，未实现”横幅和现状核对。
82. **两处文案不一致**（design-system：`CAL_MARK` 和 `LEVEL_LABEL`）→ ✅ 同一概念的文案集中在一个 labels 模块；如果确实需要两套，要列对照表，并注明改的时候两处一起改。

---

## 5. 本项目特有的内容（不应进入通用 skill）

- **科研 Atlas 的领域模型**：Workstream、Checkpoint（Park 的三行：停在哪 / 还没想通 / 下次第一步）、NextAction 状态机、Readout、Ask、Digest、Deliverable，以及 TiTok、DL、通信原理等具体工作线，`docs/research-*.md` 和 `source-register.md`。
- **Muse 协议**（`docs/muse-protocol.md`）：语音助手直接提交到 main、单元切换检查清单、`data:` 前缀、日报由谁写。可以通用化的只是“非代码写入者的操作手册”这个**模式**，具体规则不通用。
- **来源等级的具体取值**（`verified_file`/`user_reported`/`historical_discussion`/`pending_verification`/`sample`）和 CAL/USR/UNCAL/MATH 校准标记。通用 skill 只保留“内容带 provenance 等级、AI 产出默认最低信任”这个思路。
- **“focus 最多 3 条”和三栏仪器面板设计**：象牙色和陶土色 token、读数滚动、扫描线、时间轨、24 小时 NEW 徽标。这些是这个产品的审美选择。
- **“开始学”和交接提示词**、`park_extract`、DeepSeek/Gemini 双档的具体分工（日常 / 难点）、内嵌导师功能的取舍过程。
- **中文专有的细节**：全部中文 UI 文案、CJK 字体回退、汉字不进滚轮。通用 skill 只保留“i18n 与 CJK 截图字体”这一条提醒。
- **用户个人化的决策**：用户不在网页上打字、只服务一个人、不制造负罪感（冻结不算逾期）、AI 不参与推荐排序。
- **具体数值**：512 KB 数据上限、每 IP 每 10 分钟 40 次、80 KB 请求体、50 秒预算、30 天 cookie。通用 skill 只保留“要设上限，并写测试断言”的原则，数值按项目定。

---

## 附：给通用 skill 的最小骨架建议

1. 第一天就建好：四层目录 + ESLint 边界 + zod 契约 + `validate` 脚本 + 门禁命令 + CI 镜像 + AGENTS.md（双入口）+ `not-found/error/global-error` + 安全头 + `.env.example`（只写变量名）。
2. 每个功能都要有：schema（strict + 上限）、服务端二次鉴权、同源和 Content-Type 校验、限流、`no-store`、AbortSignal 透传、测试（含负例）。
3. 每次合并都要：跑一遍门禁，grep 已删除的符号，同步文档，更新决策日志，把数据提交和代码提交分开。
4. 审计时：按 P0–P3 和维度编号建清单，分批次、标补丁，先抽查确认问题存在；互不重叠的批次用 worktree 子代理并行，合并后补一次文档同步。
