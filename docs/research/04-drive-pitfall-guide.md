# 04 · Drive 避坑指南拆解：《Next.js全栈安全与可靠性经验清单.md》

- 来源：Google Drive 文件 id `1lBYmhB9WbF2Blkr3gOa0ViPWK1po5o_U8mJz8Gb-Xqw`。只读，全文已读：约 1,656 行、89 KB，一次读取后按章节逐段读完。
- 文档自带标题：《Next.js（App Router）+ Edge/Node + Zod + 流式 LLM + Vercel + GitHub CI 全栈安全与可靠性实战手册》，"更新时间：2026-11-27"。
- 文档自述：内容依据 OWASP、Next.js、Vercel、MDN、WCAG 2.2、WHATWG、Vitest/Jest/Playwright、ESLint、GitHub Actions 及 OpenAI/Anthropic/Gemini 官方文档整理。没能核验出处的条目，文档自己标了"未验证"。
- 本文所有版本号、CVE、数值均**照抄原文**。本次会话没有联网复核（见第 3 节）。

标签约定：
- 网站类别：`创意`（创意前端/展示站）、`工具`（工具类应用）、`内容`（内容站/博客/文档）、`看板`（dashboard）、`全栈`（带 auth/数据库/AI 的全栈应用）、`全部`。
- 阶段：`前端`、`后端`、`数据库`、`上线`。阶段对应 Web Coding Skill 的"前端 → 后端 → 数据库 → 上线"。
- 条目编号 `a1`…`h6` 对应原文"章节字母 + 序号"。`清单` 指"上线前自查清单（28 项）"，`守则` 指"AI 助手改代码时的守则（14 条）"。

---

## 1. 文档结构概览

原文共 8 个主题章节（a–h，共 49 条），后面跟两个汇总章节。每条都按"严重程度 / 来源与日期 / 典型症状 / 根因 / 检测方法（rg/curl/测试）/ 修复模式（代码）/ 反模式（代码）"的固定模板写。

| 章节 | 条数 | 讲什么 |
|---|---|---|
| a. 鉴权与会话 | 7 | 把 middleware/proxy.ts 当唯一鉴权点会被绕过（CVE-2025-29927 等），因此要建 DAL 纵深鉴权。另讲 Cookie 属性（`__Host-`）、HMAC 常量时间比较、Route Handler/Server Action 的 CSRF、Vercel 上的限流与 IP 伪造、Edge 与 Node runtime 差异、登录回调的 Open Redirect。 |
| b. 输入校验（Zod） | 6 | `req.json()` 没有体积上限会导致 DoS；Zod 默认 `.strip()` 会造成契约漂移；`.max()/.trim()/.min()` 的顺序有讲究（涉及 ReDoS 与空白绕过）；只校验 ID 格式防不住 IDOR 和路径穿越；还有 `z.input/z.output` 不一致、`z.coerce.boolean()` 的陷阱，以及 ZodError 泄露内部结构。 |
| c. 流式 LLM | 7 | AbortSignal 透传（防僵尸计费）、首 token 之后不能再切换模型、prompt injection 与流式 Markdown 的 XSS/数据外泄、日志里的密钥脱敏、SSE 头/帧格式/UTF-8 截断/心跳、推理 token 吃光输出预算（以及各家参数弃用）、`finish_reason` 校验与 `include_usage` 末块越界。 |
| d. 数据完整性 | 6 | 写入要用白名单，防 mass assignment 和原型链污染；输出要裁剪成 DTO；append-only 存储要有乐观锁防 TOCTOU；CI 浅克隆和全零 before SHA 的问题；`JSON.stringify` 比较不可靠，应改用 RFC 8785；PR 合成提交会让基线漂移。 |
| e. 测试与 CI | 7 | `pull_request_target`（"Pwn Request"）与 `run:` 注入、GITHUB_TOKEN 最小权限与 SHA 固定（CVE-2025-30066）、异步断言"假绿"、`pipefail` 与跳过类假绿、paths 漏匹配与 3,000 文件上限、反例测试、`timeout-minutes`/`cancel-in-progress`/全零基线。 |
| f. 架构边界 | 6 | `server-only`（它不是鉴权）、动态 import 与 `@/*` 别名绕过 ESLint 分层规则、barrel 重导出把服务端模块拖进客户端包、`node:` 前缀、`eslint-disable` 治理、`server-only` 在 Vitest 里报错的处理。 |
| g. 可访问性与前端 | 6 | 焦点环、粘性栏遮挡焦点、路由切换后焦点去向；hydration mismatch（#418/#423/#425）与 setInterval 陈旧闭包；WCAG 2.2 对比度与暗色模式；`<dialog>` 的 `showModal`/`inert`；前端请求竞态与 AbortError；`prefers-reduced-motion`。 |
| h. 依赖、构建与 Vercel | 6 | 大版本升级时配套依赖不匹配、`--legacy-peer-deps` 造成双份实例；Vercel 区域与 `maxDuration`（504）；Node 版本跨环境漂移；`npm audit fix --force` 和 `npm install` 绕过锁文件；`postinstall` 供应链风险；只审计生产依赖。 |
| 上线前自查清单（28 项） | 28 | 把 a–h 压缩成可执行的门禁命令或测试，分四组：鉴权与输入（10）、流式 LLM 与数据（7）、CI 与架构（6）、a11y/前端/部署（5）。 |
| AI 助手改代码守则（14 条） | 14 | 写给 AI coding agent 的硬规则：不得把 proxy 当唯一鉴权点、不得写 `eslint-disable`、不得写假绿测试、不得用 `--legacy-peer-deps`，等等。这一节最接近 skill 的 system 规则。 |

---

## 2. 按 skill 维度重新归类的 checklist 规则

### 2.1 通用（任何网站都适用：依赖卫生、工具链）

- [h3] Node 版本以 `.nvmrc` 为唯一事实源。CI 里写 `actions/setup-node` + `node-version-file: '.nvmrc'`，并同步 `package.json` 的 `engines.node` 和 Vercel Project Settings。不要在 CI 硬编码 `node-version: '20'`。〔全部｜前端（项目初始化时）〕
- [h4] CI 一律用 `npm ci`，不用 `npm install`（后者会改写 lockfile）。禁止不经评审就运行 `npm audit fix --force`（会跨大版本升级）。〔全部｜前端→上线〕
- [h1] 禁用 `--legacy-peer-deps` 掩盖 ERESOLVE。大版本升级要按官方 upgrade guide 同步升级配套依赖（`@types/react`、`eslint-config-next` 扁平配置、Zod v4 API）。用 `npm ls react react-dom zod` 检查有没有双份实例（症状是 "Invalid hook call"）。〔全部｜前端→上线〕
- [h6] CI 门禁用 `npm audit --omit=dev --audit-level=high`，阻断运行时的高危/严重漏洞。devDependencies 的告警单独分级跟踪。禁止写 `npm audit || true`。〔全部｜上线〕
- [h5] 评估在 CI 和带凭证的环境里使用 `npm ci --ignore-scripts`（需要编译原生插件的包单独加白名单），并锁定 lockfile 的完整性哈希，防范 `preinstall/postinstall` 供应链攻击。〔全部｜上线〕
- [f5/守则3] 禁止用无说明的 `// eslint-disable-next-line` 绕过架构或安全规则。配置 `@eslint-community/eslint-comments/no-unlimited-disable`、`disable-enable-pair`、`require-description: 'error'`。CI 禁止对 `boundaries/*` 规则做 inline disable。〔全部｜前端起〕

### 2.2 仅前端

- [g1] 禁止全局 `*:focus { outline: none }`（违反 WCAG 2.4.7）。统一写 `:focus-visible { outline: 2px solid #005fcc; outline-offset: 2px; }`。〔全部｜前端〕
- [g1] 有 sticky/fixed 头尾栏时设置 `html { scroll-padding-top: 88px; scroll-padding-bottom: 80px; }`（数值按栏高调整），防止焦点被遮挡（SC 2.4.11 / F110）。〔全部｜前端〕
- [g1] SPA/App Router 客户端路由切换后，在 `useEffect` 里把焦点移到新页面的 `<h1 tabIndex={-1}>`。Next.js 的 `<RouteAnnouncer />` 只做 aria-live 播报，不移动焦点。〔全部（Next 特有部分仅 App Router）｜前端〕
- [g2] 渲染期禁止调用 `Date.now()`、`toLocaleTimeString()`、`Math.random()`、`window`/`localStorage`/`matchMedia`，否则会触发 React #418/#423/#425 hydration 报错。动态值放进 `useEffect`，`suppressHydrationWarning` 只用在单层节点上。〔全部 SSR 站｜前端〕
- [g2] 用 `TZ=UTC LANG=ja_JP.UTF-8 npm run dev` 启动，配合 Playwright 监听 `pageerror`/console，断言没有 hydration 报错。〔全部 SSR 站｜前端〕
- [g2] 高频定时器隔离在叶子 Client Component 里。写成 `setCount(c => c + 1)` 的函数式更新，并返回 `() => clearInterval(id)`。〔创意/看板/工具｜前端〕
- [g3] 对比度按 WCAG 2.2 AA：常规文本 ≥ 4.5:1，大号文本 ≥ 3:1，UI 边界/状态/图形 ≥ 3:1，不得四舍五入。用 Playwright + `@axe-core/playwright` 分别在 `colorScheme: 'light'` 和 `'dark'` 下跑 `withRules(['color-contrast'])`。〔全部｜前端〕
- [g3] 暗色模式不要靠降低透明度（如 `text-white/40`）调颜色，改用语义化色阶 token。半透明浮层用高不透明度遮罩（如 `bg-neutral-950/85`）。可交互控件不能套"禁用态"的低对比样式。〔全部｜前端〕
- [g4] 弹窗用 `<dialog>` + `showModal()`，让它进入 Top Layer、自动 inert 背景并生成 `::backdrop`。不要用 `<dialog open>` 或 `show()`。非原生弹窗要给背景容器加 `inert`。测试方法：连按 10 次 Tab，焦点始终留在 dialog 里，且 Escape 能关闭。〔全部｜前端〕
- [g5] `useEffect` 里的异步请求要用 `AbortController`，清理时执行 `controller.abort()` 和 `reader?.cancel()`，超时用 `AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)])`。catch 里静默忽略 `err.name === 'AbortError'`。〔工具/看板/全栈｜前端〕
- [g5] 竞态测试：用 Playwright `page.route` 把第一次请求延迟 500ms、第二次立即返回，断言最终 UI 只显示第二次的结果。〔工具/看板/全栈｜前端〕
- [g6] 全局 CSS 加 `@media (prefers-reduced-motion: reduce)` 兜底：`scroll-behavior: auto !important`，动画/过渡时长 `0.001ms !important`。JS 侧在 `useEffect` 里订阅 `matchMedia`，`scrollIntoView` 按偏好选 `auto` 或 `smooth`。用 `page.emulateMedia({ reducedMotion: 'reduce' })` 验证。〔创意（尤其重要）/全部｜前端〕
- [c3-前端部分] 渲染 LLM 或用户 Markdown 时不要开 `rehype-raw`；非开不可时，`rehype-sanitize` 必须紧跟在它之后。自定义 `urlTransform`，只放行同源或白名单内的 `https:` 链接，拦截 `javascript:`、`data:` 和未授权的外链图片。〔内容/全栈(AI)｜前端〕

### 2.3 后端 · API

- [b1] 解析 JSON 之前先限制体积：先检查 `Content-Length`，再用 `req.text()` 并按字节复核（示例 `MAX_BYTES = 256 * 1024`），超出返回 413，之后才 `JSON.parse` 和做 Zod 校验。禁止直接 `await req.json()`。〔工具/看板/全栈｜后端〕
- [b6] 接口边界统一用 `safeParse()`，只返回脱敏后的错误摘要。不要把 `err.issues` 原样返回客户端。〔全部有 API 者｜后端〕
- [a6] DB 驱动、`node:crypto`、重型依赖只放在 `runtime = 'nodejs'` 的 Route Handler/DAL 里。Edge 路由只用 Web API（`crypto.subtle`、`fetch`、基于 HTTP 的客户端）。Edge 禁止 `eval`/`new Function`。〔全栈｜后端〕
- [f1/守则2] 服务端专用模块（DAL/DB/LLM）首行写 `import 'server-only'`。没加这一行的模块一旦被 Client Component 导入，非 `NEXT_PUBLIC_` 的环境变量会被静默替换成 `""`。注意 `server-only` 只是构建期边界，不等于运行时鉴权。〔全栈/看板｜后端〕
- [f2] 分层规则用 `eslint-plugin-boundaries`（它能分析静态 import、`require()` 和动态 `import()`），配合 `eslint-import-resolver-typescript`（用于解析 `@/*` 别名）和 `import/no-dynamic-require`。原生 `no-restricted-imports` 管不到动态 import。验证方法：故意写一行 `await import('@/server/db')`，`npx eslint .` 必须报错。〔全栈/看板｜后端（初始化分层时）〕
- [f3] 禁止跨层 barrel（`index.ts` 同时重导出客户端工具和服务端模块）。客户端和服务端代码物理分目录（`src/client/*` vs `src/server/*`），按具体文件路径导入，并用 `boundaries/entry-point` 约束入口。〔全栈/看板｜后端〕
- [f4/守则4] Node 内置模块一律写 `node:` 前缀（`node:crypto`、`node:fs`、`node:path`），ESLint 打开 `unicorn/prefer-node-protocol`（或 `import/enforce-node-protocol-usage`）并设为 error。edge 文件里不得引入这些模块。〔全部有服务端代码者｜后端〕

### 2.4 鉴权 · 安全

- [a1/守则1] `middleware.ts`（Next 16 起改名为 `proxy.ts`）只做乐观检查，不能当唯一的鉴权边界。每个 Server Component 数据读取、Server Action、Route Handler 内部都要独立调用 DAL 的 `verifySession()`（`import 'server-only'` + React `cache()`）。〔全栈/看板（有登录）｜后端〕
- [a1/清单1] Next.js 安全版本门禁：原文要求 15.x ≥ 15.5.29、16.x ≥ 16.4.5，覆盖 CVE-2025-29927（`x-middleware-subrequest` 伪造，影响自托管 `next start`/`output: 'standalone'`，Vercel 平台不受影响）、CVE-2026-64642（Turbopack + `i18n.locales` 只配一个时 proxy 鉴权被跳过）、GHSA-f3mh-rxg3-f5g2。这些版本号**必须先查当前安全公告**。〔全部 Next 站｜前端（建项时）+上线〕
- [a1/清单2] 自托管或预发环境上探测：`curl -i -H "x-middleware-subrequest: middleware:middleware:middleware:middleware:middleware" <staging>/dashboard`，应返回 307/401/403。〔全栈（自托管）｜上线〕
- [a2] 会话 Cookie 用 `__Host-` 前缀，不设 `domain`（显式写 `Domain=example.com` 会把 cookie 暴露给所有子域，引发 cookie tossing），固定 `path: '/'`，并设 `httpOnly`、`secure`，`sameSite: 'lax'` 显式写出（Safari/Firefox/Chromium 的默认值不一致）。〔全栈｜后端〕
- [a2] 在 Node runtime 里用 `(await cookies()).set(...)` 写 cookie。未打补丁的版本中，Edge Route Handler 的 `NextResponse.cookies.set()` 会把值写进 `x-middleware-set-cookie` 响应头，绕过 HttpOnly（GHSA-f3mh-rxg3-f5g2）。〔全栈｜后端〕
- [a3/守则8] HMAC/CSRF token 不能用 `===` 比较。调用 `crypto.timingSafeEqual` 之前先校验 hex 格式、偶数长度、字节长度相等，否则会抛 `ERR_CRYPTO_TIMING_SAFE_EQUAL_LENGTH` 导致 500。Edge 上用 `crypto.subtle.verify('HMAC', …)`。单测覆盖 `""`、`"abc"`、`"a".repeat(200)` 三种输入，都应返回 false 且不抛错。〔全栈（webhook/签名）｜后端〕
- [a4/守则7] GET 不做任何状态变更（会被 `<img>` 或 prefetch 误触发）。依赖 Cookie 鉴权的变更类 Route Handler 必须调用 `assertSameOrigin`：`Sec-Fetch-Site` 只允许 `same-origin`/`none`；没有该头时 `Origin` 必须精确等于允许值（不能用 `startsWith`，`null` 一律拒绝）。CORS 防不住 CSRF。Route Handler 没有内置 CSRF 防护；Server Actions 虽然内置了 Origin 校验，但请求里没有 `Origin` 时会跳过。〔全栈｜后端〕
- [a5] 限流不能用进程内 `new Map()`（Serverless 多实例下失效）。改用 Vercel WAF 边缘限流加 `@upstash/ratelimit` 这类基于 HTTP 的分布式存储，按 `x-vercel-forwarded-for` + `userId` 复合限流。不要信任 `x-forwarded-for` 的首段。AI 接口和登录接口必须加限流（防 LLM 账单被刷爆、防爆破）。〔全栈/工具（有公开 API）｜后端〕
- [a7] 登录和回调的 `next` 参数统一用 `sanitizeRedirectPath`：拒绝 `//`、`/\`，用 `new URL(raw, origin)` 解析后校验 origin 一致且没有 username/password，最后只返回 `pathname+search+hash`。测试矩阵：`//evil.com`、`/\evil.com`、`https://evil.com`、`javascript:alert(1)`、`https://app.example.com@evil.com`。另外不要在 `next.config` 的 `redirects()/rewrites()` 里拼接请求输入（CVE-2026-64645）。〔全栈｜后端〕
- [b4] ID 要限定格式（`z.string().uuid()` 或 `/^[a-zA-Z0-9_-]{1,64}$/`），防路径穿越。DAL 查询的 WHERE 里必须带 `session.userId`/`tenantId` 做所有权校验（防 IDOR）。测试：`../secret` → 400，他人资源 → 403/404。〔全栈/看板｜后端+数据库〕
- [c4/守则10] catch 块和日志器统一做脱敏（`authorization`、`x-api-key`、`cookie`、`sk-*` 正则 → `[REDACTED]`），只记录 `err.name`/`err.message`/错误码，向客户端只返回固定错误码。禁止 `console.error(err)` 打印整个对象、禁止 `String(err)` 回传前端。〔全部有服务端者｜后端〕

### 2.5 数据库 · 数据契约

- [b2/守则5] 所有外部输入边界（Route Handler / Server Action / Webhook）统一用 `z.strictObject({...})` 或 `.strict()`，未知字段返回 400。禁止 `.passthrough()`。〔全栈/工具/看板｜后端〕
- [b3/b5/守则5] Zod 链顺序是"先上限、再裁剪、后正则"：`z.string().max(1000).trim().min(1).max(120)`。`.max()` 必须在 `.trim()`/`.regex()` 之前（防 ReDoS 和超大分配），`.trim()` 必须在 `.min(1)` 之前（否则 `"   "` 能通过校验）。〔全部有表单/API 者｜后端〕
- [b5] 区分 `z.input<typeof S>` 和 `z.output<typeof S>`：前端表单类型不要误用 `z.infer`。带 `.transform()`/`.default()` 的 schema 不要同时用于表单初始值、API 校验和持久化反序列化（不幂等）。往返序列化可参考 Zod codecs。〔全栈/工具｜前端+后端〕
- [b6] 布尔类 query 参数不要用 `z.coerce.boolean()`（`"false"` 会变成 true），改用 `z.enum(['true','false']).transform(v => v === 'true')`（Zod v4 也可以用 `z.stringbool`）。〔全部有 API 者｜后端〕
- [d1/守则6] 写库时显式白名单拣选字段，例如 `{ displayName: input.displayName, bio: input.bio }`。禁止黑名单解构（`const { isAdmin, ...rest }`），防 `role`/`tenantId`/`__proto__`/`constructor.prototype` 注入。反例测试提交 `__proto__` 和 `role`，断言没有被写入。〔全栈｜数据库〕
- [d2/守则6] API/RSC 输出走 DTO 映射或 Prisma `select` 白名单，禁止 `return Response.json(user)` 返回整行。集成测试断言响应里不含 `passwordHash`/`secret`/`internalFlags`。〔全栈/看板｜数据库〕
- [d3] append-only 存储（审计日志、JSON/JSONL 账本）写入时带 `If-Match`/`expectedSha`/`expectedVersion` 乐观锁，冲突返回 409。CI 跑前缀一致性校验：新版本的前 N 条规范化后要与基线逐条一致。并发测试同时发两个 POST，两条都应保留，或者其中一条收到 409。原文标注"未验证"。〔全栈/内容（文件即数据库）｜数据库〕
- [d5] 签名、摘要、幂等比较不要用 `JSON.stringify(a) === JSON.stringify(b)`，改用符合 RFC 8785（JCS）的确定性序列化。〔全栈（有签名/账本）｜数据库〕

### 2.6 AI 集成

- [c1/守则9] 流式 LLM 路由把 `AbortSignal.any([req.signal, AbortSignal.timeout(120_000)])` 传给上游 fetch/SDK，并在 `ReadableStream.cancel()` 里调用 `upstream.body?.cancel()`。否则客户端断开后上游继续计费，还会占用共享的 1,024 个 FD。测试：curl 发起请求 1 秒后 Ctrl+C，日志里应立刻打印中止。〔全栈(AI)｜后端〕
- [c2/守则9] 降级到备用模型只能发生在第一个有效 chunk 之前：等 `reader.read()` 拿到首块再返回 `Response(stream)`，切换模型时剥离供应商专有参数（strict schema、`thoughtSignature`）。首块发出后再失败，就发带内 SSE `event: error\ndata: {"code":"STREAM_INTERRUPTED"}\n\n`，严禁把备用模型的输出拼进同一个流。〔全栈(AI)｜后端〕
- [c2] 重试策略：OpenAI 429 要区分可重试的 `rate_limit_exceeded`（遵守 `Retry-After`）和不可重试的 `insufficient_quota`；Anthropic 529 `overloaded_error` 应退避，或切换模型/区域。〔全栈(AI)｜后端〕
- [c3] Prompt injection（OWASP LLM01:2025）：不可信文本只放在 user/tool 角色里，工具最小权限，高危操作要人工确认。E2E 注入 `<img src=x onerror=alert(1)>`、`[x](javascript:alert(1))`、`![leak](https://evil.com/1.png)`，断言没有脚本执行、没有 `javascript:` 链接、没有第三方图片请求。〔全栈(AI)｜前端+后端〕
- [c5/守则9] SSE 响应头：`Content-Type: text/event-stream; charset=utf-8`、`Cache-Control: no-cache, no-transform`、`Content-Encoding: none`（防 gzip/br 缓冲）。载荷用 `JSON.stringify({ text })` 保证单行，帧之间用 `\n\n` 分隔，每 15 秒发一次 `: keep-alive\n\n`。客户端解码用 `decoder.decode(value, { stream: true })`，防中文/Emoji 被截断成 U+FFFD。检测命令：`curl -i -N -H "Accept-Encoding: gzip, br" …/api/chat`。〔全栈(AI)｜后端+前端〕
- [c6] 推理模型的 `max_completion_tokens`（OpenAI）和 `maxOutputTokens`（Gemini）同时包含推理 token 和可见输出，预算要留足（4096–16384+），否则会出现 HTTP 200 但内容为空。思考深度用 `reasoning_effort` / `output_config.effort` / `thinking_level` 控制。原文称 Claude 4.7+ 已移除 `thinking.budget_tokens`，应改用 `thinking: { type: "adaptive" }` + `output_config: { effort }`；Gemini 3/4 改用 `thinking_level`。这些参数**必须先查当前文档**。〔全栈(AI)｜后端〕
- [c7/守则9] 每次生成都要校验 `finish_reason`/`stop_reason`：值为 `length`、`max_tokens`、`MAX_TOKENS`、`content_filter`、`refusal`、`SAFETY` 时按未完成处理并报错，不得入库。只有 `stop`/`tool_calls` 算正常结束。〔全栈(AI)｜后端+数据库〕
- [c7] 开启 `include_usage: true` 后，最后一个 chunk 的 `choices` 是 `[]`，要用 `chunk.choices?.[0]` 安全访问。测试：设 `max_tokens: 10`，应得到 TRUNCATED 错误。〔全栈(AI)｜后端〕
- [c6-监控] 告警规则：`finish_reason` 为 length 类且可见文本为空时，记录 "Reasoning exhausted output budget"。〔全栈(AI)｜上线〕

### 2.7 部署 · Vercel

- [h2] 慢速 LLM 路由显式写 `export const runtime = 'nodejs'` 和 `export const maxDuration = 300`。原文数值：Edge 必须在 **25 秒**内发出首包，之后最多流式 300 秒；Node Fluid Compute 默认 300 秒，Hobby 最大 300，Pro/Enterprise 最大 800。超时会报 `EDGE_FUNCTION_INVOCATION_TIMEOUT` / 504。〔全栈(AI)｜上线〕
- [h2] `preferredRegion` 要和数据库所在区域对齐，否则每次往返多出数十到上百毫秒。用 `vercel inspect <url> --json` 核对每个函数的 timeout 和区域。原文对默认区域 iad1 的说明标注"未验证"。〔全栈/看板｜数据库+上线〕
- [a5] Vercel 前面如果还有自定义反代（如 Cloudflare），外层可能覆盖 `x-forwarded-for`，应该取 `x-vercel-forwarded-for`。〔全栈｜上线〕
- [a1] 区分部署形态：CVE-2025-29927 只影响自托管的 `next start`/standalone，Vercel 平台不受影响。skill 应记录部署目标，再决定跑哪些探测。〔全部 Next 站｜上线〕
- [清单] 上线前把"上线前自查清单（28 项）"当作 gate。每项都有对应的 rg/curl/测试命令，按站点类别裁剪：内容站和创意站只需要 a11y、依赖、部署这一组。〔全部｜上线〕

### 2.8 CI · 测试

- [e3/守则11] 异步断言必须 `await expect(...).rejects`。用 try/catch 断言异常时，必须配合 `expect.assertions(n)` 或 `expect.fail()`。vitest 配置里打开 `test.expect.requireAssertions: true`，ESLint 启用 `jest/no-conditional-expect`、`jest/valid-expect`、`jest/valid-expect-in-promise`。用 fake timers 时，先挂好 `.rejects` 再调用 `advanceTimersByTimeAsync`。〔全部有测试者｜前端起〕
- [e6/守则11] 禁止不带参数的 `.rejects.toThrow()`（遇到 TypeError 也会通过）。每个 Route Handler 和 Zod 契约都要有 400/401/403 反例测试，并精确匹配错误类型或错误码，例如 `expect.objectContaining({ name: 'ZodError' })`。〔全栈/工具/看板｜后端〕
- [e4/守则11] 禁止 `if (!process.env.X) return;`（fork PR 没有密钥时会静默变绿）。缺少环境变量就 `throw`。禁止 `--passWithNoTests`，禁止残留 `.only`/`.skip`：Playwright 配 `forbidOnly: !!process.env.CI`，Vitest 配 `allowOnly: !process.env.CI`，ESLint 把 `jest/no-disabled-tests` 设为 `'error'`。〔全部｜前端起〕
- [e4/守则12] 工作流里显式写 `defaults: run: shell: bash`。不指定时用的是 `bash -e {0}`，**不含** `-o pipefail`，`npm test | tee` 失败时 step 仍是绿的。独立 `.sh` 脚本顶部写 `set -euo pipefail`。〔全部｜前端起〕
- [e7/守则12] 每个 Job 设 `timeout-minutes`（示例 15；默认值 360 分钟）。`concurrency.cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}`，防止误杀 main 上正在跑的部署。〔全部｜前端起〕
- [e5] `paths:` 过滤要覆盖子目录和所有扩展名（`src/**/*.ts`、`**/*.tsx`、`.mts`、`.cts`），`src/*.ts` 匹配不到子目录。必需的状态检查不要窄化 `paths:`：单次 diff 超过 3,000 个文件时，工作流可能不触发，PR 会永久 Pending。安全类正则要加 `^…$` 锚点。〔全部｜前端起〕
- [e1/守则12] 不需要 Secrets 的测试一律用 `pull_request`，不用 `pull_request_target` 去检出并执行 PR 代码（"Pwn Request"）。`run:` 里不得直接插值 `${{ github.event.* }}`，要先放进 `env:` 中间变量（如 `TITLE: ${{ github.event.pull_request.title }}`）。另外启用 CodeQL for GitHub Actions。〔全部｜前端起〕
- [e2/守则12] 工作流顶层写 `permissions: {}`，再按 Job 最小授权（如 `contents: read`）。第三方 Action 固定到 40 位 commit SHA，不用 `@v4` 这类可变 tag（tj-actions/changed-files 投毒事件，CVE-2025-30066），并启用 Dependabot 的 `github-actions` 更新。〔全部｜前端起〕
- [f6] 导入了带 `server-only` 的模块时，Vitest/Jest/tsx 会报 "cannot be imported from a Client Component"。解决办法是在 `vitest.config.ts` 里把 `server-only` mock 成空模块（或配置 `resolve.conditions` 加上 `react-server`），**不要删业务代码里的 import**。〔全栈/看板｜后端〕
- [g1–g6] a11y 和前端的回归统一放进 Playwright：Tab 巡检、axe light/dark、dialog 焦点陷阱、竞态延迟、`reducedMotion`、`pageerror` 零 hydration 报错。〔全部｜前端〕

### 2.9 远程 GitHub 工作流（GitHub 远程会话 / CI 里看历史）

- [d4] 需要做历史比对的 Job（diff、merge-base、append-only 校验）要写 `actions/checkout` + `fetch-depth: 0`。默认值 1 会导致 `fatal: bad object` 或 `Not a valid object name origin/main`。〔全部｜前端起〕
- [d4/e7] 新分支第一次 push 时，`github.event.before` 是 40 个 0。脚本里要判断：`before` 全零或为空时，先 `git fetch origin main`，再回退到 `git merge-base origin/main HEAD`。〔全部｜前端起〕
- [d6] `pull_request` 事件下检出的是 `refs/pull/N/merge`（分离头指针上的合成合并提交），所以不要用 `HEAD~1`/`HEAD^` 做基线，统一用三点语法 `git diff origin/${{ github.base_ref }}...HEAD`。原文标注"未验证"。〔全部｜前端起〕
- [守则 1–14] 把"AI 助手改代码守则 14 条"整体移入 skill 的硬规则区。远程会话里 agent 无人值守，最容易出现的偷懒方式是 `eslint-disable`、`test.skip`、`--legacy-peer-deps`、`npm audit fix --force`、删除 `server-only`，这几种都要显式禁止。〔全部｜全部阶段〕
- [守则12] agent 修改 `.github/workflows/*` 时必须保留 `permissions: {}`、`defaults.run.shell: bash`、Job 级 `timeout-minutes` 和 SHA 固定。这几项建议做成 CI 自检（rg 门禁），不能只靠 agent 自觉。〔全部｜前端起〕
- [清单] 远程会话里没有浏览器的时候，清单中的 curl 和 Playwright 检测就是"上线前验证"的主要手段，需要提前在 CI 里准备好对应的 job。〔全部｜上线〕

---

## 3. Next.js 特有 vs 框架无关；过时或易变项

### 3.1 Next.js 特有（换框架后需要改写或删除）

- a1（middleware/proxy.ts、DAL、CVE-2025-29927、CVE-2026-64642）。
- a2 的 GHSA 部分（`NextResponse.cookies.set` / `x-middleware-set-cookie`）。注意 `__Host-` 规则本身与框架无关。
- a4 的 Server Actions 部分（内置 Origin 校验、请求缺 Origin 时跳过）。
- a6（Edge Runtime；Next/Vercel 概念）。
- a7 的 `redirects()/rewrites()`（CVE-2026-64645）部分。
- c1 的 `request.signal` 写法（但"把客户端断开传播到上游"这个原则通用）。
- f1、f3、f6（`server-only`、RSC 模块图）。
- g1 的 `<RouteAnnouncer />`、g2 的 hydration（所有 React SSR 都有，Next 最常见）。
- h1 的 Next 16 `next lint` 失效；h2（Vercel 平台；用 Next 时最常见）。

### 3.2 与框架无关（可以原样放进通用 skill）

- a3（HMAC）、a4 主体（`Sec-Fetch-Site` + Origin、禁止 GET 写操作）、a5（serverless 限流、IP 头）、a7 主体（open redirect 矩阵）。
- b 全部（Zod 是 TS 通用库；其中 b1 的体积上限规则适用于任何后端）。
- c2–c7（LLM 流式、SSE、重试、`finish_reason`、prompt injection、日志脱敏）。
- d 全部，e 全部，f2/f4/f5（ESLint/TS 通用），g3–g6（WCAG/DOM 通用），h3–h6（npm/Node 通用）。

### 3.3 过时或可能随版本变化：skill 里应写成"先查当前文档"

| 项 | 原文内容 | 为什么易变 / 风险 |
|---|---|---|
| Next.js 安全版本 | 15.x ≥ 15.5.29、16.x ≥ 16.4.5；CVE-2026-64642/64645、GHSA-f3mh-rxg3-f5g2；"July/November 2026 Security Release" | 每次安全发布都会更新。本次会话没联网，**无法核实这些编号和版本**。skill 应写成："建项和上线前查 nextjs.org/blog 的安全发布和 GHSA，取最新补丁版本"。 |
| Next 15 vs 16 | `middleware.ts` → `proxy.ts` 改名，`next lint` 失效 | 用户项目是 Next.js 15，文档按 16 写。skill 必须先读 `package.json` 确认大版本，再选文件名和 lint 方案。 |
| Server Actions CSRF 行为 | 内置 Origin vs Host 校验，缺 Origin 时跳过 | 属于框架内部行为，查 `serverActions`（如 `allowedOrigins`）的当前文档。 |
| Vercel 限制 | Edge 首包 25 秒、流式 300 秒；Node 默认 300，Hobby 300 / Pro·Enterprise 800；1,024 FD；默认区域 iad1（未验证） | 套餐和 Fluid Compute 的参数经常调整，查 vercel.com/docs/functions/limitations。 |
| LLM 参数与模型名 | `gpt-5.5`、`o3`、Claude 4.7+ `thinking: {type:"adaptive"}` + `output_config.effort`、Gemini 3/4 `thinking_level`、`include_usage`、`finish_reason` 取值、429/529 语义 | 变化最快的一类，必须先查各家当前 API 文档。部分来源是第三方博客（LLM Gateway、SonexLabs、developersdigest 等），权威性一般。 |
| Zod 版本 | v4 的 `z.strictObject`、`z.stringbool`、codecs、"Zod 4.5"；v3→v4 后 `err.errors` 变为 undefined | 查 zod.dev 当前版本。v3 和 v4 写法不同，skill 要先确认版本。 |
| `actions/checkout` SHA | `8f4b7f84864484a7bf31766abe9204da3cbe65b3 # v6` | 不能照抄示例 SHA，要从官方 release 取当前 SHA，或交给 Dependabot 维护。 |
| GitHub Actions 行为 | 默认 `bash -e {0}`、默认 360 分钟、paths 3,000 文件上限 | 相对稳定，但属于平台行为，写成"以 workflow-syntax 文档为准"。 |
| 测试工具配置键 | Vitest `test.expect.requireAssertions`、`allowOnly`；Playwright `forbidOnly` | 配置键名随大版本迁移，查当前文档。 |
| ESLint 插件和规则名 | `eslint-plugin-boundaries`、`@eslint-community/eslint-comments/*`、`import/enforce-node-protocol-usage`、`unicorn/prefer-node-protocol` | 插件重命名和 flat config 迁移比较频繁。 |
| 浏览器新 API | `HTMLDialogElement.closedBy`、`AbortSignal.any` | 要先查兼容性。另外 h3 说"Node 20 上 `AbortSignal.any is not a function`"，据我所知该 API 在 Node 20.3.0 / 18.17.0 已加入，只影响早期 20.x，**需复核**。 |
| 原文自标"未验证" | d3、d6、f4、h3、h4、h5、h6，以及 a6/f3/h1/h2 的部分细节 | 可以作为经验规则保留，但不要当成权威结论来引用。 |

### 3.4 原文中会误导 agent 的技术瑕疵（编进 skill 前要修正）

1. **`rg -L` 用错了**。原文反复用 `rg -L "pattern" files` 来找"不包含某模式的文件"，例如检查 DAL 覆盖、`server-only`、`permissions: {}`、`timeout-minutes`、`shell: bash`。但在 ripgrep 里 `-L` 是 `--follow`（跟随符号链接），"列出不匹配的文件"应该用 `rg --files-without-match`（`grep -L` 才是那个意思）。照抄这些门禁会**永远不报错**，本身就是"假绿"。
2. **glob 写法不对**。`app/api/**/route.ts`、`src/server/**/*.ts` 作为 shell 参数时，没开 `globstar` 不会递归。应改用 `rg -g '**/route.ts' …`。
3. **`__Host-` 与 dev 环境冲突**。b1/a2 示例写的是 `secure: process.env.NODE_ENV === 'production'`，但 `__Host-` 前缀要求必须是 Secure，所以开发环境里 `secure: false` 的 `__Host-` cookie 会被浏览器拒绝。dev 环境需要另外处理：要么用 https localhost，要么 dev 下换一个 cookie 名。
4. **b1 的体积限制并不彻底**。示例在缺少或伪造 `Content-Length`（chunked 传输）时，`req.text()` 依然会把整个 body 读进内存，文字里说的"流式读取字节上限"在代码里并没有实现。另外 `Buffer.byteLength` 只能在 Node 下用，Edge 不能用。
5. **单行 rg 启发式会漏报**。`rg "z\.object\(" | rg -v "\.strict\(\)"` 只能检查同一行，schema 跨行写时会漏，只能当提示用，不能当门禁。

---

## 4. 明显缺失的主题（相对于通用网站开发 skill）

文档偏重"全栈 + AI + CI 安全"，对创意站、内容站、看板的覆盖很薄，数据库层几乎空白。缺的主要有：

1. **数据库本体**：迁移策略（Prisma/Drizzle migrate、回滚）、serverless 下的连接池（Neon/Supabase pooler、Prisma Accelerate）、索引、事务和并发（d3 只讲了 JSON 文件）、备份恢复、种子数据，以及 dev/preview/prod 三套库的隔离。
2. **HTTP 安全头**：CSP（nonce 与 Next 的配合）、HSTS、`X-Frame-Options`/`frame-ancestors`、`Referrer-Policy`、`Permissions-Policy`，全都没提。CSP 本可以作为 c3 Markdown XSS 的兜底。
3. **鉴权方案本体**：选用哪个库（Auth.js/Clerk/Supabase Auth/Lucia 等）、密码哈希（argon2/bcrypt）、session 轮换与吊销、OAuth state/PKCE、MFA、账号找回、邮箱验证。文档只讲了 cookie 和 CSRF 细节。
4. **Next 缓存与渲染语义**：静态/动态渲染、ISR、`revalidate`/`revalidateTag`、fetch cache 默认值（15 和 16 不同）、`use cache`，以及"缓存把私有数据发给其他用户"这类风险。这对内容站和看板都很关键。
5. **性能**：Core Web Vitals（LCP/CLS/INP）、`next/image` 和 `next/font`、bundle 分析、动态 import 拆包、第三方脚本。没有 Lighthouse CI 门禁。创意站在动画性能和 WebGL 上的取舍也没讲。
6. **SEO 与内容**：`metadata` API、OG 图、sitemap/robots、canonical、结构化数据、i18n 路由、MDX/CMS 接入、RSS。
7. **可观测性**：错误追踪（Sentry 等）、结构化日志、告警、uptime 监控、LLM 成本和 token 用量看板。只有 c6 提了一句告警。
8. **环境变量与密钥管理**：`.env` 分层、`NEXT_PUBLIC_` 暴露面（f1 只是顺带提到）、Vercel 和 GitHub 的 secrets 同步、密钥轮换、preview 环境用哪套密钥、用 `@t3-oss/env`/Zod 在启动时校验 env。
9. **Webhook / 支付 / 邮件**：幂等键、重放防护（时间戳窗口）、重试、Stripe 签名（a3 只讲 HMAC 比较）、邮件发送与退信处理。
10. **文件上传**：大小和类型校验、魔数检测、直传对象存储（presigned URL）、图片处理、病毒扫描。
11. **AI 集成的其余部分**：用 Zod 校验 LLM 的结构化输出（tool use/JSON schema）、prompt caching、按用户的成本上限和配额、eval 与回归测试、RAG 数据隔离（多租户向量检索）、模型和 prompt 版本管理、内容审核。
12. **部署流程**：preview deployment 保护（Vercel Deployment Protection）、分支与环境映射、回滚、域名/DNS/HTTPS、feature flag、数据库迁移与部署的先后顺序。
13. **前端工程基础**：响应式和移动端断点、浏览器兼容基线、表单 UX 与错误态、loading/empty/error 三态、状态管理、design token 和组件库选型、暗色模式切换防闪烁（只在 g2 的来源里出现过）。
14. **隐私与合规**：cookie consent、分析工具（GA/Plausible）的隐私影响、GDPR 数据删除和导出、PII 最小化。c4 只覆盖了日志。
15. **远程 GitHub 会话的工作方式**：分支和 PR 粒度、没有本地浏览器时怎么验证 UI（Playwright 截图上传为 artifact、Vercel preview 链接）、会话容器资源限制、在 CI 里缓存依赖、用 PR 模板和 required checks 约束 agent。文档只覆盖了 CI 安全和 git 历史比对。
16. **E2E/视觉回归基础设施**：Playwright 在 CI 的安装和缓存、视觉快照、测试数据隔离、mock LLM（录制回放）。

**对 skill 的建议**：把本文档当作 `全栈` 和 `AI` 两类路由的安全与可靠性附录。`创意/内容/看板` 三类只引用 2.1、2.2、2.8 和 2.9 的子集。第 4 节缺的主题需要从其他资料补齐。
