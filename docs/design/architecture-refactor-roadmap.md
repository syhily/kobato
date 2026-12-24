# Kobato 架构重构路线图（Architecture Refactor Roadmap）

> 本文件是长期重构的唯一施工图。每次 goal turn 开始前先读本文件，按“当前里程碑”推进，完成子项后把 `[ ]` 改为 `[x]`
> 并随该阶段一起 commit。
> 本文件不随上下文压缩丢失；不要凭记忆中的临时计划偏离本文件。

## 0. 进度总览

- [x] **M0 基线与现状盘点**：确认 Mega Batch 5 已全量验证并提交；产出三份精确清单（受众错配表、信封契约表、domain
      `viewer?` 参数清单）。
- [ ] **M5 后台任务与批处理生命周期统一**：所有定时任务、周期
      flush、批处理器收敛到一个注册/调度入口；批处理只保留一套通用队列与 dead-letter 重放机制；关停顺序集中管理。
- [ ] **M6 管理端组件原语统一与设置表单去样板**：两套平行 base-ui
      原语合并为单一组件层；`SettingsInput/Select/Switch/Checkbox/Combobox` 壳收敛；`useSettingsCard` 取消
      `toState/fromState`。
- [ ] **M7 审计发射与横切关注点统一**：审计事件改为统一声明点或领域事件发射；审计 `action` 测试改为文案映射完整性断言。
- [x] **M1 战役一：oRPC 受众归位与声明式鉴权**：`public` 纯匿名可达、`account` 登录自助、`admin`
      管理端；权限矩阵收敛到契约元数据与统一 guard；消灭 domain 层可选 `viewer?` 跳过权限检查的隐患。
- [x] **M2 战役二：读链路去信封与 SDK 边界净化**：内部 oRPC output 去掉重复的 `{ kind: 'ok', etag, ... }`
      业务信封；ETag/304/Cache 语义收拢到 HTTP 边界且不破坏外部 URL；Hono 服务端中间件迁出 `@kobato/sdk` 的公共模块面。
- [x] **M3 战役三：领域聚合重组（22 域 → 15 个正交域）**：合并 `posts`+`pages`+`content` 为
      `publishing`，`comments`+点赞+`webmentions` 为 `engagement`，二进制资产统一进 `media`，`auth`+`users` 合并为
      `identity`；跨域 import 收敛到各域的 `service.ts` / `query.ts` 公开面。
- [x] **M4 战役四：跨表事务上移至领域服务与测试护栏转向契约**：`db` 层不再私自跨聚合写表；domain
      服务显式编排同步事务；删除 pin 内部文件路径/私有函数名的脆弱测试；测试 RPC/loader 返回值用契约 Zod schema 桥接。

---

## 1. 目标架构蓝图

项目由三个角色组成，边界必须清晰：

1. **后端（`packages/server` + `apps/kobato` 的 Node 宿主）**
   - 是 SPA 管理面板（`apps/kobato` 浏览器端）的 headless API 服务，也是前端 SSR（`apps/sayaka`）的数据源。
   - 同时提供对外公开 HTTP 资源（feed、图片/头像、品牌资源、字体、sitemap、JSON 内容接口、WordPress 兼容 URL、分页
     URL）。
   - 内部与前端之间的主通信协议是 **oRPC**，分三个受众命名空间（挂载在 `/rpc` 下，由 `packages/api/src/contract.ts` 的
     `apiContract` 聚合）：
     - `public`：**匿名可访问**的公开读取与公开互动（无需 session user；游客评论按评论开关/限流/CAPTCHA
       等公开规则处理）。
     - `account`：**已登录用户自助**（个人资料、我的会话、passkey、我的评论、我的站内通知收件箱与回复）。只要要求
       `context.viewer` 非空，procedure 就属于 `account`（或 `admin`），不允许放在 `public`。
     - `admin`：**管理面板操作**。允许 admin 专属，或明确向 author
       开放的端点（文章/媒体/标签等）；“哪些角色能调”写在契约元数据里，由统一中间件执行，不在 handler 和 domain
       里重复手写角色 if。

2. **管理端（`apps/kobato` 浏览器 UI）**
   - 通过 `@kobato/sdk/browser/client` 的类型化 oRPC client 调后端；服务端渲染/route loader 通过受控 seam 调后端。
   - 不直接 import 后端 domain 实现；对 `@kobato/server/*` 的 import 必须落在
     `apps/kobato/tests/arch/server-public-surface.test.ts` 白名单内。

3. **公开 SSR 前端（`apps/sayaka`）**
   - 通过 `@kobato/api/client/create-server-client` 的 `createKobatoServerClient` 调后端 oRPC（类型由契约推导）。
   - loader 直接消费强类型契约返回值，不再手工拆 `{ kind, etag, payload }` 信封；ETag / Cache-Control / 304 的 SSR
     响应行为由 sayaka HTTP 边界统一映射。
   - 浏览器 bundle 严禁引入 `node:*`、`apiContract` 或 `@kobato/api/contracts/admin/*`（由
     `client-bundle.test.ts`、`public-message-namespaces.test.ts` 守住）。

### 标准数据链路（重构完成后的样子）

```
HTTP / oRPC 请求
  → http/middlewares（requestContext：解析 session → viewer）
  → oRPC 统一 guard 链（requireAuth / 契约声明的 requiredRoles / 限流 / domainErrorGuard）
  → controller（薄：解 wire input、调 domain service、把结果写入 responseHeaders、记审计事件）
  → domain service.ts / 域内模块（业务规则、权限/所有权断言、跨表同步事务编排、缓存失效、事件钩子）
  → @kobato/db/sqlite/operations（按聚合纯查询/写入原语，接收 DbExecutor，不跨聚合私自改表）
  → SQLite（node:sqlite，事务内同步 .run()/.all()）
```

sayaka 公开读取链路（重构后）：

```
浏览器 → sayaka route loader / 公开资源路由
  → createKobatoServerClient（转发 cookie/locale 等必要上下文）
  → 后端 public oRPC procedure（返回纯 DTO；HTTP 层处理 ETag / 304 / Cache-Control）
  → sayaka HTTP 边界统一把结果与响应头写回 SSR Response
  （中间不再有 domain DTO → pipeline 信封 → 契约信封 → sayaka unwrap 的多次拆装）
```

---

## 2. 长期工程约束（任何战役都不得违反）

1. **Import 路径规范**
   - `packages/*` 与 `tools/*`（`src` 和 `tests`）包内 import 一律写完整包名路径（如
     `@kobato/server/domains/identity/service`），禁止 `./`、`../` 以及 `@/`、`@tests/` 别名（唯一既有例外：React Router
     生成的 `./+types/...`）。
   - `apps/kobato` 与 `apps/sayaka` 内统一用 `@/`（测试可用 `@tests/`）。
   - 跨包引用禁止用相对路径逃逸包根（`structure-conventions.test.ts` 已 pin）。

2. **无桶文件（No barrel re-export）**
   - `packages/{server,api,db,sdk}/src` 禁止 `export ... from`，也禁止 `import { a } from './x'` 后再
     `export { a }`（`structure-conventions.test.ts`）。
   - 本路线图的“域公开入口 `service.ts` / `query.ts`”必须是**直接定义并导出函数/类型的业务模块**，不是 re-export
     转发桶。

3. **契约受众依赖方向**
   - `contracts/public` 只能 import `public`（及 `floor`、根模块）；`contracts/account` 可 import
     `public`、`account`；`contracts/admin` 可 import `public`、`account`、`admin`。
   - 被两个受众共享的 wire 类型/schema 下沉到 `contracts/primitives.ts` 或更底层公共契约模块，禁止把 `admin`
     专属类型下沉后让 `public` 反向依赖 `admin`。
   - `packages/api/src/contracts/**` 不允许无 importer 的孤儿模块。

4. **server 分层红线（`apps/kobato/tests/arch/server-layers.test.ts`）**
   - `infra` 不 import `domains`/`http`/`render`/`bootstrap`；`floor` 不 import
     `infra`/`domains`/`http`/`render`/`bootstrap`；`domains` 不 import `bootstrap`/`http`/`render`；`render` 不 import
     `http`。
   - `domains`、`http/pipelines`、`http/controllers` 不 import `react-router`，不出现
     `throw redirect(`、`throw new Response(`、`notFound(`、`redirectPermanent(`。
   - 需要设置响应头/状态语义时：通过 `context.responseHeaders` 设置 header（参照
     `avatar.controller.ts`、`backup.controller.ts` 的 download），或返回符合既有 `resourceAnswer`
     契约的信号结构，**不要返回或 throw 裸 `Response`**。
   - `http/controllers` 与 `http/pipelines` 不 value-import `drizzle-orm`、`node:sqlite`、`@duckdb/node-api`。
   - `rawMessageDescriptor` 只允许出现在 `infra/http/errors.ts`。
   - `render/` 到 `domains/` 的 import 必须命中 `RENDER_DOMAIN_IMPORTS` 表；改目录结构时同步更新该表。

5. **外部 URL 与 SSR 兼容**
   - 已部署的公开页面、feed、图片/头像、WordPress 兼容、分页、sitemap、robots 等外部 HTTP
     URL、状态码、缓存与重定向语义保持不变。
   - **oRPC 内部契约路径与 output 形状允许 breaking**，前提是 `apps/kobato`（SPA 与 loader）、`apps/sayaka`（loader 与
     SSR）和全部测试在同一批内同步改完。
   - SSR 关键标记必须 hydration-safe：lazy fallback 与 resolved 结构一致；投影音乐播放器标记与 hydrate 后暂停卡片 parity
     不变。
   - 审计动作词汇约束：`audit-action-vocabulary.test.ts` pin 的 `action:` 字面量计数为 78；新增动作走映射表（如
     `simpleEntityAuditActions`、`CONTENT_AUDIT_ACTIONS`）而非散落字面量。

6. **类型与 Zod 纪律**
   - 外部/持久化 JSON（`JSON.parse`、DB JSON 列、磁盘 sidecar、第三方 HTTP、缓存反序列化）在边界用顶层 Zod schema
     校验，桥接后下游直接用 `z.output` 强类型。
   - 不为消强转而造薄包装 helper、假类型谓词或一层转发函数。真实框架/TS 语言边界（如 `contract-implementation.ts` 的代理
     implementer 树）保留集中 `unsafeCast`，禁止裸 `as`。
   - `zod` lint 规则：
     - `zod/no-function-scoped-schema`：schema 定义在模块顶层，不在函数体内写 `z.*()`。
     - `zod/no-dynamic-schema-value`：字段值写 `z.object({...})` 字面工厂链或 import 的 schema 绑定；不要用本地自定义
       `.catch`/`.refine` 变量作字段值（内联 `z.string().trim().catch(...)` 或模块顶层直接导出绑定）。
     - `zod/prefer-string-schema-with-trim`：默认 `.trim()`，确实要保留空白时用 `verbatimStringSchema` 并附 lint 说明。
     - `curly` 强制花括号；未使用的 type/import/参数一律删除（`no-unused-vars`）。
   - 禁止全仓跑 `oxlint --fix`（会误删泛型参数）；格式化只跑 `pnpm run fmt`。

7. **测试与提交节奏**
   - 中途不频繁跑 vitest；用秒级 `tsc --noEmit`（注意过滤 `packages/warmup` 的 `virtual:kobato-route-warmup`
     噪音，或先跑 typegen）和 `pnpm exec oxlint -c oxlint.config.ts <files>` 做快速反馈。
   - 里程碑内部**允许并鼓励拆成 2～4
     个结构完整、可独立编译通过的子批次**，每个子批次跑一次全量链：`pnpm run fmt && pnpm run lint && pnpm run test && pnpm run build`。
   - 后台跑全量链时**不改任何源文件**；日志末尾追加 `EXIT=$?` 并以日志里的 `EXIT=0` 为准（不能只看 Bash 工具
     exit_code）。
   - 全绿后按主题拆多个语义英文 commit（imperative lowercase subject）。同一轮刚跑完四件套且未再改源文件时，允许
     `git commit --no-verify` 避免重复跑钩子；否则让 husky 正常执行。不 push。
   - 不修复与当前改动无关的既有问题；若发现顺手要改的行为语义，先确认它是否有测试 pin 的**有意契约**（例如
     `users-admin.test.ts` 明确要求 `mailFailedRolledBack` 错误响应不含 `params`，这是脱敏设计，不可“修好”成带参数）。

---

## 3. 防漂移硬条款（最高优先级）

- **禁止**把“清理 `export type A = B` 别名转发”“把零散 `unsafeCast` 换成谓词或 Zod”“去掉单行 wrapper / 多余
  `String(id)`”这类工作**单独作为一整批的主题**，在 M1～M4 四个里程碑全部完成之前一律如此。
- 上述清理只允许**顺带出现在当前战役触达的文件中**（例如重命名/迁移某文件时顺手去掉里面的多余别名）。
- 禁止只做“本批凑够 50 个文件的表面整理”。每个子批次必须让当前里程碑的某个可验证指标前进（例如：某个错配 procedure
  已迁受众并删掉旧路由；某个域的跨域 import 已收敛到 `service.ts`/`query.ts`；某张平行树文件已删除）。
- 遇到既有测试 pin 住旧结构时，**先判断该 pin 属于“契约/外部行为”还是“内部结构”**：
  - 属于外部行为（URL、HTTP 状态码、公开 wire 字段、权限边界结果）→ 必须保持行为或显式更新契约与两端实现，不改行为本身；
  - 属于内部结构（import 了哪个内部文件、私有函数叫什么、文件分几层）→ 直接更新或删除测试，让测试改 pin
    公开行为，不做削足适履的代码保留。

---

## 4. 各战役详细施工图

### M0：基线确认与精确盘点（1 个短批次）

**目标**：在干净基线上拿到三张事实表，作为 M1/M2/M3 施工清单写回本文件附录或阶段 commit message。

1. 确认 Mega Batch 5 的后台全量 `test + build` 结果（读日志最后一行 `EXIT=`）。
   - 若绿：按主题拆 commit 提交，工作区清空。
   - 若红：只修本次改动引入的失败（重点关注 `mock-ctx` 改为真实 session 后是否有测试依赖 session
     副作用、`drizzle.mock()` 替换 `{}` 后是否有测试调用了 DB 方法、`stub-kobato`
     路由树构造是否正常、`readHeadings`/`readStringArray` 的 Zod 改写是否影响混排数组），修到全绿再提交。
2. 用脚本/grep 盘点以下三张表（不改业务逻辑，纯读取）：
   - **受众错配表**：遍历 `packages/server/src/http/controllers/**/*.ts` 和 `packages/api/src/rpc/**/*.ts`，列出所有
     `implementAuthed`/`implementAuthor`/`implementAdmin` 实现的 procedure 路径，标出挂在 `apiContract.public.*`
     下的项；反向列出 `implementPublic` 挂在 `account`/`admin` 下的项。
   - **信封契约表**：grep `'etag'`、`kind: 'ok'`（或 `z.literal('ok')`）在 `packages/api/src/contracts/public/` 与
     `packages/api/src/rpc/public/` 中的位置，列出所有返回 `{ kind, etag, ... }` 的 procedure 及 `apps/sayaka`
     中消费它们的 loader/模块。
   - **domain 权限参数表**：grep `viewer\?:` 或 `viewer:.*\| undefined` 在 `packages/server/src/domains/`
     中的位置，列出所有接受可选 viewer 并据此做权限分支的函数。

**M0 验收**：三张清单已产出，工作区只有文档/清单相关文件（若有）且无业务代码改动；基线 HEAD 全绿。

---

### M1：战役一 —— oRPC 受众归位与声明式鉴权

#### 4.1.1 已确认的现状实证（施工起点）

- `packages/server/src/http/controllers/public/notifications.controller.ts`
  - 使用 `implementAuthed(notificationsContract)`（来自 `@kobato/api/rpc/public/notifications`），所有 handler 都读
    `context.viewer.id`（`list`、`unreadCount`、`markRead`、`markUnread`、`thread`、`reply`）。
  - 这是典型的“登录用户自助”被放进 `public`。
  - 对应的 admin 端通知管理在
    `controllers/admin/notifications.controller.ts`（`implementAdmin(adminNotificationsContract)`：`sendDirect`、`sendBroadcast`、`recall`），归属正确。
- `public/comments` 混入登录/管理调用：
  - `controllers/public/comments.controller.ts` 中既有匿名提交，也有读 `context.viewer` 的分支（第 51 行 `isAdmin`、第
    102/119 行 `sessionUser`），以及 `asCommentItemWire(updated)` 这类编辑类返回。
  - admin SPA 的 `apps/kobato/src/ui/comments/EditCommentDialog.tsx:47` 通过 `orpcQuery.public.comments.getRaw`
    拉取原文——管理面板调用了 `public` 契约。
  - 同时
    `account/comments-authed.controller.ts`（`contracts/account/comments.ts`）已存在，说明评论目前被人为切成了三块（public、account、admin）。
- `admin` 契约里混用角色：
  - `controllers/admin/uploads.controller.ts`：用 `implementAuthed` + `ensureCreateRole`（调用 `staged-upload-claim.ts`
    的 `uploadRequiresAdmin`）放行 author 上传 generic image，其余 kind 要 admin。
  - `controllers/admin/images.controller.ts`：`implementAuthor`；domain `images/admin-mutate.ts` 用
    `canEditImage(viewer, existing)` 区分 uploader 与 admin。
  - `controllers/admin/tags.controller.ts`：`list`/`upsert` 用 `implementAuthor`，`delete` 用
    `implementAdmin`；`upsertAdminTag` 里 update 分支检查 `viewer && !hasAtLeast(viewer.role, 'admin')`，而 create
    分支不查——即**当前允许 author 新建 tag、只有 admin 能改/删
    tag**。先确认这是有意设计还是遗漏，并在权限矩阵里写死（不要顺手改掉后让测试翻车而不自知）。
  - `controllers/admin/posts.controller.ts`：`implementAuthor`，domain 层到处传 `viewer?: ViewerIdentity` 并在
    `assertOwnPostOr404(meta, viewer)` 中判 `canEditPost`。
  - `controllers/admin/music.controller.ts`：`implementAuthor`，向 `updateMusicMetadata`/`deleteMusic` 传
    `{ id: context.viewer.id, role: context.viewer.role }`。
- **最危险的设计隐患——可选 viewer 即跳过鉴权**：
  - 例如
    `assertOwnPostOr404(meta: PostMetaRow | null, viewer?: ViewerIdentity)`：`if (viewer && !canEditPost(viewer, meta))`
    —— 调用方一旦漏传或传 `undefined`，权限检查直接消失。
  - 同类：`assertMusicEditableByViewer(row, viewer?)`、`requireEditableAdminImage(db, id, viewer?)`、`canPreviewPostDraft(viewer?, meta)`。
  - 根因：把“鉴权上下文的提供”变成了可选参数，匿名读取和已登录写操作共用同一函数签名。

#### 4.1.2 目标设计

**A. 契约级权限声明（在 `packages/api/src/rpc/define-procedure.ts` 扩展 kobato meta）**

先读 `packages/api/src/rpc/define-procedure.ts`，了解 `getKobatoMeta` 与 `defineQuery`/`defineMutation` 的实现。在
kobato 自定义 meta 类型中新增可选字段（保持向后兼容的默认推导）：

- `access?: 'public' | 'authenticated' | 'author' | 'admin'`
  - `'public'`（默认，与 `implementPublic` 对齐）：匿名可访问，不强制 viewer。
  - `'authenticated'`：要求 `context.viewer !== null`（映射到 `implementAuthed`）。
  - `'author'`：要求 `hasAtLeast(viewer.role, 'author')`（admin 也满足）。
  - `'admin'`：要求 `hasAtLeast(viewer.role, 'admin')`。
- 在 `packages/server/src/http/orpc-base.ts` 提供统一的实现入口（或让 `implementPublic`/`implementAuthed`
  等保留为具名薄工厂，但内部统一读取契约 meta 推导 guard 链）：
  - 推荐做法：新增/统一 `implementForContract(contract)`（名字与现有风格保持一致即可），根据 procedure 的 `access`
    meta（若未显式写，则继承分组默认 access）挂载对应 guard。避免在一个 procedure 上既挂 `requireRole('author')` 又在
    handler 里查 `hasAtLeast(role, 'admin')`。
  - 保留 `implementAdmin` 等现有工厂作为过渡，但要求同一 router 不再混用 `impl`（author）+ `adminImpl`（admin）两份
    implementer 只因为同契约不同 procedure 权限不同——改为**按 `access` meta 由契约本身区分每个 procedure 所需角色**。

**B. 受众迁移清单（明确目标位置）**

1. **站内通知迁移到 `account`**：
   - 把 `packages/api/src/contracts/public/notifications.ts` 中用户自助相关的 input/output schema
     与类型（`listNotificationsInput`、`NotificationDto`、thread/reply/markRead 等契约用到的类型）迁到
     `packages/api/src/contracts/account/notifications.ts`（或 `contracts/account/` 下合理命名；`NotificationKind` 等被
     admin 发送契约复用的词汇按方向规则放在 `public`/`account` 可共享的低层——注意 `contracts/admin/notifications.ts`
     当前只用 primitive `idString`，不依赖 `public/notifications`，迁移很容易）。
   - 新建 `packages/api/src/rpc/account/notifications.ts`，把 `notificationsContract` 从 `rpc/public/` 移到
     `rpc/account/`。
   - 把 `controllers/public/notifications.controller.ts` 移到 `controllers/account/notifications.controller.ts`，改用
     `implementAuthed`（或按 meta 的 `access: 'authenticated'`）。
   - 在 `contract.ts`（`apiContract` 组合处）、`api-router.ts` 中从 `public.notifications` 移除，挂到
     `account.notifications`（或并入 `account` 下现有合适子树，保持命名一致）。
   - 更新所有客户端调用方（`apps/kobato` 通知抽屉/铃铛相关 UI 若在 `packages/sdk/src/browser/notifications/`，改
     `orpcQuery.account.notifications.*`；检查 `apps/sayaka` 是否也消费通知接口）与所有测试 stub
     key（`'public.notifications.*'` → `'account.notifications.*'`）。
   - 删除空的旧契约文件（注意 `contracts` 孤儿检查）。

2. **评论域拆分归位**：
   - 完整列出 `contracts/public/comments.ts`、`contracts/account/comments.ts`、`contracts/admin/comments.ts` 及 `rpc/`
     对应文件的全部 procedure。
   - 匿名读取公开已审评论、提交游客/登录评论（如果允许匿名入口按 session 归属用户）→ 留
     `public.comments`（若是公开互动，契约 output 不得泄露 `ip`、`email`、`ua`——`commentBaseDto` 不含 `ip`/`ua`/`email`
     已是对的，继续保持）。
   - 登录用户编辑自己的评论、删除请求、查看自己评论列表 → 全部收拢到 `account.comments`（合并 `public/comments`
     中的登录态分支与 `account/comments`）。
   - 管理后台用的 `getRaw`（看 `EditCommentDialog.tsx` 用的字段是 `body` 等原文）：如果返回原文/敏感字段，迁入
     `admin.comments`（或 `account.comments` 中仅作者本人/admin 可查的端点——管理后台统一走
     `admin.comments.getRaw`，最干净）。
   - 更新 `apps/kobato/src/ui/comments/*`、`apps/sayaka/src/ui/comments/*`（sayaka 里登录用户的“编辑我的评论”应调
     `account.comments`，未登录状态不渲染入口）及测试 mock key。

3. **逐域确定 `admin` 契约的角色矩阵并写进契约 meta**：
   - 为下列契约的每个 procedure 显式声明
     `access`（先从下表默认值开始，跑权限相关测试后按测试揭示的既有预期收敛差异，差异要记录在 commit message）：
     - `adminPostsContract`：默认 `author`；`delete`/`restore`/`publishLatest` 等是否 admin
       限定以既有测试断言为准；`mySummary` 为 `author`（本人范围由必填 actor 限定）。
     - `adminPagesContract`：`admin`（当前 `implementAdmin`）。
     - `adminImagesContract`：`author`（uploader 本人或 admin 可编辑/删除，由 domain 用非空 actor 判定）。
     - `adminUploadsContract`：procedure 级用 `access: 'authenticated'` + 契约/kind 规则 `uploadRequiresAdmin`（因为
       `kind === 'image'` 且 `metadata.kind === 'generic'` 允许 author/登录用户上传，create 和 claim
       两处共享同一谓词）。确认 setup 流程的 `setupBackup` 走独立的 setup 流程鉴权，不被 `admin` 上传覆盖。
     - `adminTagsContract`：`list`/`upsert` 为 `author`（或按既有测试 pin 的 create/update
       差异显式表达，若现有差异是隐式 bug 则在文档与 commit 中说明并修正），`delete` 为 `admin`。
     - `adminMusicContract`：以既有测试 pin 的角色为准（当前 `implementAuthor`）。
     - `adminCategoriesContract`、`adminFriendsContract`、`adminBackupContract`、`adminUsersContract`、`adminSettingsContract`、`adminBrandingContract`、`adminFontsContract`、`adminCacheContract`、`adminAuditLogContract`
       等纯管理契约：全部 `admin`，确认没有用 `implementAuthor` 误放的。

**C. 消除 domain 层可选 `viewer?` 与重复查库**

- 在 `domains/identity/` 建立明确的操作者类型（M1 阶段可先放在 `domains/auth/rbac.ts` 或 `domains/auth/actor.ts`，M3
  合并时移入 `identity`）：

  ```ts
  export interface Actor {
    readonly id: number // 数值型用户 id（在边界已由 idFromString 转换）
    readonly role: Role // 'admin' | 'author' | 'visitor'
  }
  ```

- 写操作 domain 函数的 `actor: Actor` **必填**（不再 `viewer?: ViewerIdentity`）。controller 从已鉴权的 `context.viewer`
  构造一次 `{ id: idFromString(context.viewer.id), role: context.viewer.role }` 传下去，内部不再重复
  `idFromString(context.viewer.id)` 和拼 `{ id, role }` 对象。
- 读操作区分清楚：
  - 公开读：函数名与参数不带 viewer（例如 `findPublishedPostBySlug`），只走 `liveEntityWhere`。
  - 后台/预览读：接受必填 `actor: Actor`，内部显式判权限。
- 删除所有 `if (viewer && ...)` 形式的可选跳过权限分支。`assertOwnPostOr404(meta, actor: Actor)` 中 `actor` 必填：先判
  `meta === null || meta.deletedAt !== null` 抛 `NOT_FOUND`，再判 `canEditPost(actor, meta)` 抛
  `NOT_FOUND`（防探测语义保持原测试期望）。
- `pages` 与 `posts` 的 preview 权限目前不同（page 预览要求 admin，post 预览 author 可预览本人）：保留为 publishing
  域内两个明确策略函数，参数必填，不要用一个模糊 `viewer` 类型糊弄。
- 顺手合并重复的 id 转换：把通知、设置、上传等领域/控制器里残留的 `Number(id)` 改为契约层 `idString`（`/^\d+$/`）+ 边界
  `idFromString`，domain 内部函数参数直接用 `number` 型 id（不再 `string` 进来再转）。`context.viewer.id` 只在
  controller/边界的 `toActor` 处转换一次。

#### 4.1.3 架构测试与单元测试更新（M1）

- `packages/api/src/contract.ts` 组合与 `packages/api/src/rpc/contract` 相关测试：检查
  `apps/kobato/tests/arch/structure-conventions.test.ts` 中的 `apiContract.admin === adminContract` 断言仍成立。
- `contract-implementation.test.ts`：pin 了 `implementPublic` 的 guard 组合、`orderedMiddlewares` 长度。若改了 guard
  组装方式，更新为断言“契约声明的 access 对应的中间件确实执行（未登录 401 / 低权限 403）”，而不是死 pin 中间件数组长度。
- 权限行为测试（重点，不要删，改为走新 procedure
  路径）：`admin-api.duckdb.test.ts`、`users-admin.test.ts`、`posts.test.ts`、`images.test.ts`、`tags.test.ts`、`music.test.ts`
  中 401/403/越权用例必须保留并通过新路径验证。
- `public-message-namespaces.test.ts` 与 `client-bundle.test.ts`：若 sayaka 浏览器组件改用
  `orpcQuery.account.notifications`，确认不会把 `apiContract` 根对象 import 进公开 bundle（`orpcQuery`
  客户端代理的构造方式若引用根契约，需要确认它现在是怎么避免被打进公开 bundle 的，沿用同一机制）。

#### 4.1.4 M1 验收标准

1. `rg "implementAuthed|implementAuthor|implementAdmin" packages/server/src/http/controllers/public`
   **零匹配**（`public` controllers 只用公开实现）。
2. `rg "viewer\?:" packages/server/src/domains` 中不再存在“传 undefined 即跳过权限判断”的参数（剩余 `viewer?`
   必须为零；`role?: string` 之类可选角色参数也一并清零）。
3. 所有 `access: 'author'`/`'admin'` 声明都由统一 guard 执行；controller 与 domain 中不再散落
   `hasAtLeast(context.viewer.role, ...)`（`uploads` 的 kind 级 `uploadRequiresAdmin` 除外，且已收口）。
4. 管理面板作者相关页面（文章/图片/标签/音乐）与公开站点通知/我的评论端到端测试通过；外部 HTTP URL 未变。

---

### M2：战役二 —— 读链路去信封与 SDK 边界净化

#### 4.2.1 现状病灶

- **双重信封**：例如 `public.content.pages.bySlug` 返回 `{ kind: 'ok', etag, payload }`、`public.content.posts.list`
  返回 `{ kind: 'ok', etag, listing }`、`public.content.archives` 返回
  `{ kind: 'ok', etag, payload }`。业务数据被包进传输/缓存信封，再在 sayaka 端
  `apps/sayaka/src/server/unwrap.ts`（`unwrapListingPayload`、`unwrapDetail`、`streamDetailExtras`）手工拆包；同时
  `packages/server/src/http/pipelines/` 与 `controllers/public/content.controller.ts` 也做一层信号映射。
- **多分支平行 unwrap**：`apps/sayaka/src/server/unwrap.ts` 里
  `isOrpcNotFound`、`sinkUnhandledRejection`、`unwrapListingPayload`、`unwrapDetail`、`streamDetailExtras`
  分散处理错误与流式 extras，每个 route loader 都要调不同的组合。
- **SDK 混入服务端 Hono 代码**：`packages/sdk/src/` 下存在：
  - `forward.ts`（`ForwardOptions`）
  - `relay-shared.ts`（`RelayClientOptions`）
  - `scheme-fix.ts`（`SchemeFixOptions`）
  - `rum-intake.ts`（`RumIntakeOptions`）
  - `webmention-receive.ts`（`WebmentionOptions`）
    这些模块参数类型都引用 `KobatoHonoOptions`（Hono 应用选项），属于服务端接入中间件，不属于浏览器 SDK。

#### 4.2.2 目标设计

**A. RPC 返回纯业务 DTO，HTTP 语义回到 HTTP 边界**

- 对每一个 M0 盘点出的信封契约：
  - 如果 `kind` 只是 `'ok'` / `'notFound'` 的传输包装：成功路径直接返回原 `payload` / `listing`（schema 从
    `z.object({ kind: z.literal('ok'), etag, payload }).transform(...)` 形式还原为 `payload` 本身的
    schema）。资源不存在抛标准 `NOT_FOUND` oRPC 错误（带本地化 descriptor，遵循 `domainErrorGuard`）。
  - 如果 `kind` 表达**真实业务多态**（例如 `content.controller.ts`
    里区分页面类型、草稿预览状态、密码保护、重定向信号等）：保留有业务意义的判别联合，但把 `etag`/`payload`
    命名还原为有业务含义的字段名，不再叫泛化的 `payload`。
  - `etag` 处理：服务端计算后通过 `context.responseHeaders.set('ETag', etag)` 输出；客户端携带的 `If-None-Match` 由 HTTP
    资源边界（或统一的 oRPC HTTP header 中间件，读取 `context.request.headers` 后若命中则设置状态 304
    并返回空体信号）处理。
  - **注意 server-layers 红线**：controller 里不能直接 `return new Response(...)` 或
    `throw new Response(...)`。304/内容协商统一在现有的 HTTP 适配层（`packages/server/src/http/app.ts`、`hono`
    路由挂载层、或 `http/pipelines/resource-read.ts` 的 `resourceAnswer` 信号机制）落地。先读
    `packages/server/src/http/pipelines/resource-read.ts` 和 `app.ts`，复用现有 `resourceAnswer` 机制扩展成“RPC 返回值 +
    responseHeaders”一条路径，不发明第二套响应机制。
- sayaka 侧收敛：
  - 重写 `apps/sayaka/src/server/` 中 `unwrap.ts` 的消费方式：删除 `unwrapListingPayload`、`unwrapDetail`
    这类针对信封形状的拆解函数。保留单一的上游错误映射函数（把 `ORPCError` 的 `NOT_FOUND` 等映射为 React Router
    `notFound`/404 语义——注意 sayaka 不受 server-layers 约束，sayaka 是 React Router SSR 应用，可以抛 `Response` 或返回
    `data(...)`）。
  - `apps/sayaka/src/routes/**` 的 loader 直接拿到强类型 DTO，代码应缩短为“调 client → 返回 loader data（附 etag/cache
    headers）”。
  - `streamDetailExtras` 若涉及流式 extras（评论/详情次要数据
    deferred/streaming）：保留流式能力，但函数只做“拿流并透传”，不再解 `kind` 信封；检查 `AGENTS.md` 的 SSR hydration
    约束，lazy fallback 与 resolved 结构一致。

**B. 剥离 SDK 中的 Hono 服务端模块**

1. 先定位定义与全部引用：
   - `rg "KobatoHonoOptions" packages apps tools` 找到 `KobatoHonoOptions` 的定义文件与全部消费方。
   - `rg "from '@kobato/sdk/(forward|relay-shared|scheme-fix|rum-intake|webmention-receive)'" packages apps tools`
     找消费方。
2. 按消费方归属迁移（优先级从高到低）：
   - **首选**：若消费方主要是 `apps/sayaka`（或 `apps/sayaka/src/server/*` 与 `packages/server` 内部），且
     `KobatoHonoOptions` 属于 sayaka Hono 接入层配置 → 把这些模块直接迁入
     **`apps/sayaka/src/server/`**（按职责命名），消费方改相对/别名 `@/server/...` import，彻底从 `@kobato/sdk` 删除这 5
     个文件。
   - **备选**：若它们被多个独立应用作为“Kobato 后端 Hono 适配器”复用（例如 `packages/server` 或 `tools/pack` 也
     import）→ 迁到 `packages/sdk/src/server/` 下，并在 `packages/sdk/package.json` 的 `exports` 中**显式新增**
     `"./server/*": { "types": ["./src/server/*.ts", "./src/server/*.tsx"], "default": "./src/server/*.ts" }`（注意顺序：包管理器按具体模式优先匹配，`./server/*`
     必须放在 `"./*"` 之前或依赖 Node exports 最长前缀匹配规则；同时确认现有 `"./*"` 不会把 `server/`
     目录当单文件解析失败）。更新 `server-public-surface.test.ts` / `package-dag.test.ts` 若有白名单引用。
3. 检查迁移后：
   - `packages/sdk/package.json` 的 `exports` 中 `"./*"` 不会再把任何 Hono 中间件暴露成通用模块。
   - 跑 `client-bundle.test.ts`、`trace-sdk-boundary.test.ts`、`package-dag.test.ts` 验证浏览器图没有混入 `node:*` 或
     Hono 服务端代码。
   - 若移动改变了 `AGENTS.md` 中描述的 placement（“front-end-only composition in sdk, backend behavior in
     server”），把这条归属原则在 `AGENTS.md` 中补充一句（服务端 Hono 接入中间件归 `server` 或所属 app，不归通用
     `sdk`）。

#### 4.2.3 M2 验收标准

1. `rg "kind:\s*'ok'.*etag|etag:.*payload" packages/api/src/contracts/public` 中不再存在纯粹包装用信封。
2. `apps/sayaka/src/server/unwrap.ts` 大幅缩减或被拆成单一职责的 `errors.ts`（上游错误映射），不再有任何 `unwrap*`
   信封拆解函数。
3. `rg "KobatoHonoOptions" packages/sdk/src` 零匹配（或仅剩 `src/server/` 下显式服务端子路径且无浏览器文件引用）。
4. 外部公开页面、feed、图片、304/ETag 相关测试全绿；`client-bundle`、`server-public-surface`、`package-dag`
   架构测试全绿。

---

### M3：战役三 —— 领域聚合重组（22 域 → 15 个正交域）

#### 4.3.1 设计原则

- **合并的真正依据是“同一业务聚合与共同变更原因”，不是把目录数凑少**。因此：
  - `posts` 和 `pages` 是同一种内容发布聚合的两种形态 → 合并；
  - `content` 目录目前装着文章/页面生命周期、渲染辅助、点赞等多类东西（典型“杂物抽屉”）→ 拆解，分别归入真正所属的域；
  - `auth` 与 `users` 互相 import（用户管理里撤 session/删 passkey，auth 里查 user 表/用户角色）→ 合并消除环；
  - `images`、`assets`（品牌图标）、`fonts`（字体文件）、`domains/storage`（图片变体、S3
    迁移）都是对**站点二进制媒体资产**的上传/处理/存储管理 → 合并为 `media`；底层 S3/本地存储驱动仍在
    `infra/storage`，不下沉到 domain。
  - **不造新的“大杂烩 platform 目录”**：`settings`、`backup`、`audit`、`observability`、`update`、`analytics`
    各自内聚清晰，保持独立域。`music`、`friends`、`taxonomies`、`notifications`、`newsletter` 也各自保持独立。

#### 4.3.2 目标域映射表（22 个旧域 → 15 个新域，全部写死）

当前 `server-layers.test.ts` 的 `ALLOWED_CROSS_DOMAIN_IMPORTS` 中出现的全部 22 个旧 domain 名称如下，映射唯一确定：

| 新 domain（`packages/server/src/domains/`） | 吸收的旧 domain / 模块                                                                                                                                           | 内聚定义                                                                                                   |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `publishing`                                | `posts` + `pages` + `content`（**排除** `content/likes.ts`；纯正文 HTML/渲染辅助若被 `render` 引用，放入 `publishing` 对应子路径并更新 `RENDER_DOMAIN_IMPORTS`） | 文章与页面的创建、编辑、发布、定时发布、slug、修订、草稿预览、正文图片同步、OG 目标与缓存失效              |
| `engagement`                                | `comments` + `webmentions` + `content/likes.ts`（迁入为 `engagement/likes.ts`）                                                                                  | 评论与审核、点赞计数与 token、入站 webmention（互动与反馈）                                                |
| `media`                                     | `images` + `assets`（品牌图标上传与 `assets/storage.ts` 品牌 slot 文件存取）+ `fonts` + `storage`（`domains/storage` 的 S3 迁移与 image variant）                | 站点管理的二进制资产（图片、品牌图标、字体包、canvas 字体）的上传、图像处理、存储后端选择、外链 URL 与迁移 |
| `identity`                                  | `auth` + `users`（含 passkey、session、token、RBAC、csrf 逻辑中属领域状态的部分；HTTP csrf 解析留在 http 层或本域 `csrf.ts` 不变）                               | 用户、认证方式、会话、令牌、角色与所有权规则                                                               |
| `taxonomies`                                | `taxonomies`（categories、tags、shared）                                                                                                                         | 分类与标签聚合及其计数/排序                                                                                |
| `music`                                     | `music`（保留原名）                                                                                                                                              | 音乐曲目库、外部音乐源 provider、歌词与封面元数据、播放器 ID                                               |
| `friends`                                   | `friends`（保留原名）                                                                                                                                            | 友链申请、展示与海报归属                                                                                   |
| `notifications`                             | `notifications`（保留原名；跨域读用户改走 `identity/service.ts`）                                                                                                | 站内消息、广播、已读回执、通知邮件                                                                         |
| `newsletter`                                | `newsletter`（保留原名）                                                                                                                                         | 订阅者、退订签名与订阅通信                                                                                 |
| `settings`                                  | `settings`（保留原名）                                                                                                                                           | 站点 19 个设置 section 的持久化、合并、校验、加密字段、hydrate 与掩码                                      |
| `analytics`                                 | `analytics`（保留原名）                                                                                                                                          | 访问统计、PV/事件批处理、设备信标、GeoIP                                                                   |
| `backup`                                    | `backup`（保留原名）                                                                                                                                             | 备份创建、加密、恢复状态机与上传恢复                                                                       |
| `audit`                                     | `audit`（保留原名）                                                                                                                                              | 审计事件记录、批处理、归档与导出                                                                           |
| `observability`                             | `observability`（保留原名）                                                                                                                                      | OpenObserve/O2 配置、运行时同步、前端遥测配置与保留策略                                                    |
| `update`                                    | `update`（保留原名）                                                                                                                                             | 自更新检查、下载、SHA 校验与流水线                                                                         |

**关于品牌设置（settings section `assets`/`general`）与品牌图标文件的边界**：

- `media/branding` 负责品牌图标文件的二进制上传/删除/存取（`assertBrandingSlot`、`SLOT_CONTENT_TYPE`、后端
  put/get/delete）；
- 设置项 `branding` 字段里的 ref/etag 持久化仍由 `settings` section 处理。跨域调用只通过各自公开入口，不允许 `media`
  直接改 `settings` 内部表结构，或 `settings` import `media` 的内部文件（若确有 `settings -> media`
  需求，在白名单中显式登记）。

#### 4.3.3 跨域依赖规则：目录公开面替代文件名白名单

现有 `server-layers.test.ts` 的 `ALLOWED_CROSS_DOMAIN_IMPORTS` 是“domain → 允许的 domain 列表”，但**不限制 import
目标域的哪个内部文件**，所以一个域会随手 import 另一个域内部深处的小工具（例如 `domains/comments/projection` import
别的内部函数、`posts/controller` 直接 import `domains/content/audit` 等）。

改为**两级规则**并写进 `server-layers.test.ts`：

1. **方向白名单**：重写 `ALLOWED_CROSS_DOMAIN_IMPORTS` 为 15 个新域的方向表（键为上面 15
   个新名字）。初始建议表（实施后根据实际边集再收紧，删掉未用到的边）：

   ```ts
   const ALLOWED_CROSS_DOMAIN_IMPORTS: Record<string, readonly string[]> = {
     analytics: ['settings'],
     audit: [], // audit 尽量只被其他域调 recordAuditEvent，不反向依赖业务域
     backup: ['settings'],
     engagement: ['identity', 'publishing', 'media', 'settings', 'analytics', 'audit'], // 以最小实际边集收紧
     friends: ['media', 'settings', 'audit'],
     identity: ['audit', 'settings'],
     media: ['identity', 'settings', 'audit'],
     music: ['identity', 'settings', 'audit'],
     newsletter: ['settings', 'audit'],
     notifications: ['identity', 'settings', 'audit'],
     observability: ['settings'],
     publishing: ['media', 'identity', 'taxonomies', 'settings', 'audit'],
     settings: [],
     taxonomies: ['publishing', 'audit'], // 若 tag 计数查询需要读 publishing，走 publishing/query.ts
     update: ['audit'],
   }
   ```

   注意：**上面注释“以最小实际边集收紧”指实施后逐步缩小，不是允许无脑放大**。优先保持 `audit`、`settings`
   为被广泛调用的底层域，避免 `settings → publishing` 这种反向大环。

2. **公开文件面限制**：新增一条 `server-layers.test.ts` 断言——
   - 跨 domain 的 import（`source.domain !== target.domain`）的目标文件相对路径**只允许**是：
     - `domains/<domain>/service.ts`（跨域写操作/领域服务编排入口）
     - `domains/<domain>/query.ts`（跨域只读查询入口）
     - `domains/<domain>/types.ts` 或 `domains/<domain>/model.ts`（纯类型/纯值契约，如共享枚举、纯 DTO 类型，零副作用）
   - 禁止跨域 import 目标域的任何其他文件（包括 `mutations.ts`、`admin-query.ts`、`internal/*`、provider 内部实现等）。
   - 若某次确需新增公开文件，必须在 `server-layers.test.ts` 的显式常量表（例如
     `EXTRA_PUBLIC_DOMAIN_FILES`）里写明路径与理由，不能靠通配符放开。
   - **`service.ts` / `query.ts` 必须是真正的实现模块**，里面直接写跨表编排/组合本域私有模块的导出函数；禁止写成
     `import { a } from './mutate'; export { a }` 桶文件（既违反无 re-export
     测试，也是垃圾抽象）。本域其它文件可以直接被本域内部其他文件自由 import，不受此限制。

#### 4.3.4 子步骤（按顺序分 3 个子批次执行，每个子批次独立全量验证提交）

**M3a：合并 publishing（`posts` + `pages` + `content`，移除 `likes` 到 engagement）**

1. 新建 `packages/server/src/domains/publishing/`，迁入：
   - `posts/mutations.ts` + `pages/mutations.ts` → 合并为 `publishing/mutations.ts`（利用已存在的
     `RevisionLifecycle<TMeta, TPreview, TViewer>` 和 `mergedMetaPatch`、`restoreSlugWarningDescriptors`；post 特有字段
     `visible`、`pinnedAt`、`categoryId`、`tags`、`alias` 与 page 特有字段 `showFriends` 通过明确的判别参数
     `entityType: 'post' | 'page'` 或两个薄编排入口 `createPostMeta`/`createPageMeta` 内部调一个私有 `writeMeta`
     函数完成）。**目标**：删掉逐字段复制维护的平行 patch 逻辑，对外仍提供类型精确的
     `createPostMeta`/`updatePostMeta`（返回 `PostMetaRow` 相关 DTO）与 `createPageMeta`/`updatePageMeta`。
   - `posts/admin-query.ts` + `pages/admin-query.ts` → `publishing/admin-query.ts`（合并 `findEntityMetaById` +
     `assert*` 重复样板，`AdminPostsListResult`/`AdminPagesListResult` 若与契约 output 相同直接用契约类型）。
   - `posts/public-query.ts`、`posts/feed.ts` + pages 公开查询 → `publishing/public-query.ts`、`publishing/feed.ts`。
   - `posts/projection.ts`、`pages/projection.ts` → `publishing/projection.ts`。
   - `content/`
     中文章/页面共享文件（`lifecycle.ts`、`meta-fields.ts`、`invalidate.ts`、`live-gate.ts`、`scheduled-publish.ts`、`canonicalize.ts`、`image-sync.ts`、`music-snapshot.ts`、`render-warmup.ts`、`asset-url-backfill.ts`
     等）迁入 `publishing/` 对应子目录。
   - `content/likes.ts` 先直接迁到 `domains/engagement/likes.ts`（原目录文件删除）。
   - `content/audit.ts` 的 `CONTENT_AUDIT_ACTIONS` 迁入 `publishing/audit.ts`。
   - `content/urls.ts`（被 `render/seo/listing-seo.ts` 引用）：若 `entityPermalink` 等 URL 构造函数被 `api` 或 `sayaka`
     也需要，先 grep 调用方；只被 server 内部用的放 `publishing/urls.ts` 并更新
     `RENDER_DOMAIN_IMPORTS`；若属于共享纯函数词汇且 `floor` 不能依赖 `domains`，注意它当前在 `domains/content/urls.ts`
     被 `render` import（`RENDER_DOMAIN_IMPORTS` 已允许），照此迁移并更新白名单表即可。
2. 更新所有 import（包括 `http/controllers`、`http/pipelines`、`render/`、`bootstrap/`、`tests/`），删光空的旧目录文件。
3. 更新 `server-layers.test.ts` 的 `ALLOWED_CROSS_DOMAIN_IMPORTS` 键与 `RENDER_DOMAIN_IMPORTS`（如 `feed/generator.tsx`
   原来 import `domains/posts/feed` 和 `domains/content/body-html` → 改为 `domains/publishing/...`）。
4. **只在这批顺带**把 `posts/mutations.ts` 与 `pages/mutations.ts` 中剩余的重复 `try/catch rethrowSlugConflict` 和
   `loadPostExtras`/`resolveCategoryName` 样板收敛干净。
5. 跑全量四件套 → 全绿后按 `merge publishing domain` 等主题提交。

**M3b：合并 engagement 与 media**

1. `engagement`：把 `domains/comments/*` 全部迁入 `domains/engagement/comments/`（或直接放 `engagement/`
   下按职责命名，推荐子目录 `engagement/comments/` 保持清晰），`domains/webmentions/*` 迁入
   `domains/engagement/webmentions/`，`likes.ts` 放入
   `engagement/likes.ts`（评论与点赞共享部分计数/缓存上下文时只通过域内函数调用）。对外跨域公开入口放
   `engagement/service.ts` 与 `engagement/query.ts`。
2. `media`：
   - `domains/images/*` → `media/images/`（或提升一层，选一种并保持目录整洁；推荐
     `media/images/`、`media/branding/`、`media/fonts/`、`media/storage/`（变体与迁移），层次一眼能看懂）。
   - `domains/assets/*` → `media/branding/`（注意 `assets/routes.ts` 被 `render/og/assets.ts` 引用，更新
     `RENDER_DOMAIN_IMPORTS`）。
   - `domains/fonts/*` → `media/fonts/`。
   - `domains/storage/*`（`s3-migration.ts`、`image-variant.ts` 等）→ `media/storage/`。底层对象驱动继续在
     `infra/storage/`，不动 `infra/storage`。
   - 新建 `media/service.ts` 与 `media/query.ts` 承载跨域门面（供 `publishing` 同步正文图片、`friends`
     迁移海报、`settings` 检查存储迁移锁等使用）。
   - 统一 `server/assets/defaults.ts`（SVG_SLOT/BinarySlot 等）与 `media/branding` 的关系：若只有 `media` 与少量 assets
     常量表用，把纯品牌 slot 默认值放到 `@kobato/api/floor/settings/sections/assets` 或保留 `server/assets` 并确认
     `server-layers` 分类（`assets` 在 `server-layers.test.ts` 的 `layer`
     分类列表里，`['infra','http','render','bootstrap','assets','floor']`，属于受控层，保留 `server/assets/defaults.ts`
     位置不动最省事）。
3. 更新所有 import 与 `server-layers.test.ts` 表，跑全量四件套并提交。

**M3c：合并 identity 与收敛全部跨域公开面**

1. 把 `domains/auth/*` 与 `domains/users/*` 合并为 `domains/identity/`：
   - `identity/rbac.ts`（含 `Actor`、权限判定纯函数）
   - `identity/session-storage.ts`、`identity/sessions.ts`、`identity/session-guard.ts`、`identity/primitives.ts`
   - `identity/passkey/`、`identity/verification-tokens.ts`、`identity/otp.ts`、`identity/csrf.ts`、`identity/setup-token.ts`
   - `identity/account.ts`（个人资料/密码自助，原 `users/account.ts`）、`identity/users-admin.ts`（后台用户管理，原
     `users/admin.ts`）、`identity/users-query.ts`（原 `users` 下的查询文件）
   - 消除原先 `users -> auth` 和 `auth -> users`
     的内部跨目录引用：现在都在同一域内，直接域内引用，不存在跨域白名单问题。
2. 为全部 15 个新域建立 `service.ts` / `query.ts`（没有跨域需求的小域不必硬造空 `service.ts`；一旦其它域需要 import
   它，就必须走这两个文件或 `types.ts`）。用第 4.3.3 节的“公开文件面限制”断言把白名单强制跑绿。
3. `domains/users/admin.ts` 原来 import `auth/passkey/service`、`auth/session-storage` 等，合并后在 `identity`
   内直接引用；检查 `identity` 对 `notifications`（如果有邀请通知）等方向的 import 是否满足方向表。
4. 更新 `server-layers.test.ts`、`server-public-surface.test.ts`（若外部 seam import 的 server 文件路径变化）、`render`
   相关白名单与全部受影响的测试 import。跑全量四件套并提交。

#### 4.3.5 M3 验收标准

1. `packages/server/src/domains/` 下**只存在** 15
   个目录：`analytics, audit, backup, engagement, friends, identity, media, music, newsletter, notifications, observability, publishing, settings, taxonomies, update`。旧目录（`posts`,
   `pages`, `content`, `comments`, `webmentions`, `images`, `assets`, `fonts`, `storage`, `auth`, `users`）已完全消失。
2. `server-layers.test.ts` 包含并执行通过：
   - 15 域 `ALLOWED_CROSS_DOMAIN_IMPORTS` 最小方向白名单；
   - “跨域 import 只能指向目标域 `service.ts`、`query.ts` 或纯类型
     `types.ts`”断言（对违规探测样例断言为真，保证测试本身有效）。
3. 无空壳目录、无孤儿契约文件、无新增桶文件（`bans barrel re-exports` 测试通过）。

---

### M4：战役四 —— 事务边界上移与测试护栏转向契约

#### 4.4.1 现状病灶

- `packages/db/src/sqlite/operations/content/entity-lifecycle.ts` 在底层 DB 函数里硬编码跨聚合写入：
  - `syncPostTagsTx` 在 content 的 entity 生命周期文件里直接操作 `tag` 表和 `post_tag` 表；
  - `createEntityWithSlug` / `updateEntityWithSlug` 按 `input.entityType === 'post'` 分支调用 `syncPostTagsTx`；
  - `softDeleteEntityWithSlug` 在软删时直接 `tx.delete(postSearchIndex)`；
  - `reserveSlugTx` 操作 `slugRegistry`（slug 注册表可视为 publishing 领域概念，至少不应与 tag/postSearch
    混杂在一个函数里靠 `entityType` 分支扩散）。
- `entity-meta.ts` 末尾的 `postTagNameCondition` 直接引用 `postTag` 与 `tagTable`——内容 meta 模块耦合了标签表结构。
- 底层文件内手写 `type SqliteTx = NodeSQLiteDatabase`（`entity-lifecycle.ts` 第 17 行）——drizzle 事务回调传进来的 `tx`
  并不是完整的 `NodeSQLiteDatabase` 实例类型，这是一个潜在类型谎报。
- 测试层大量 `.iso.test.ts`、`repos.test.ts`、`services.test.ts` 直接 import 内部文件路径（M3
  合并时已经暴露这点：改一个文件位置要改几十个测试 import），还有大量 `parseRpcJson<T>(res)`、`loaderData<T>(result)`
  用泛型参数代替运行时校验。

#### 4.4.2 目标设计

**A. `db` 层只做原子持久化原语，跨表编排在 domain service**

1. 在 `packages/db/src/sqlite/database.ts` 定义并导出事务兼容的执行器类型 `DbExecutor`：
   - 读一下当前 drizzle `node-sqlite` 的 transaction 签名，用推导得到准确类型，例如
     `export type DbExecutor = Database | Parameters<Parameters<Database['transaction']>[0]>[0]`（若 drizzle
     支持事务嵌套则该推导天然自洽；避免 `NodeSQLiteDatabase` 硬套 tx）。
   - 需要参与跨表事务的 db operation 函数，第一参数 `db` 类型改为 `DbExecutor`（原来写 `Database` 的地方能传 `db` 也能传
     `tx`）。注意：controller/pipeline 仍然不能直接 import `drizzle-orm` 或自己开 `db.transaction`（把事务留在 domain
     service）。
2. 拆解 `entity-lifecycle.ts` 的跨聚合耦合：
   - slug 占用/保留/重登记逻辑放入 publishing 域的 slug 模块（或 `db` 中独立的 `slug-registry` 原语文件，只操作
     `slug_registry` 一张表）。
   - 标签同步拆到 taxonomy/post-tag 的 db 原语（如 `@kobato/db/sqlite/operations/content/post-taxonomy` 或
     `taxonomy/tag` 中已有的原语），由 `publishing` 的 `createPost` / `updatePost` 服务在**同一个
     `db.transaction((tx) => { ... })`** 里依次调用：
     1. 检查并写入 slug 注册表（或冲突报错）；
     2. insert/update `post` meta 行；
     3. 同步标签种子与 `post_tag` 关联；
     4. 写 revision / 返回新 meta。
   - 软删 / 搜索索引：搜索索引 `post_search_index` 的删除/重建由 `publishing` 服务在事务里显式调用 `post-search`
     原语完成；`db` 的 meta 删除原语只改 meta 表的 `deleted_at`（若 `slug_registry` 释放也必须同生共死，由 publishing
     在同一事务里调用释放 slug 原语）。
   - `entity-meta.ts` 的 `postTagNameCondition` 移到 `publishing` 的查询条件模块或
     `post-taxonomy.ts`（看调用方归属），不在通用 meta 模块里 import 标签表。
   - `restoreEntityReclaimingSlug` 里的 `publishedRevision` 查询可以保留为 db 读原语组合，但 slug 冲突警告判定规则留在
     `publishing` domain（已有 `restoreSlugWarningDescriptors`）。
3. **node-sqlite 同步事务纪律（极其重要）**：
   - 本项目 DB 驱动是 `node:sqlite`（`drizzle-orm/node-sqlite`），`db.transaction((tx) => ...)` 是**同步事务**。
   - 在事务回调中**只能调用 `.run()` / `.all()` 同步原语，严禁 `async` 回调或 `await`**（async 回调会导致事务提前
     commit/句柄释放后仍写库）。
   - bcrypt、对象存储 put/delete、远程 HTTP 拉取、图片压缩等异步 IO 一律放在事务**之前**准备好（计算好
     hash、下载好字节、处理好图片），事务内部只做纯 DB 读写。`music/mutate.ts` 与 `images/upload.ts`
     已经是“先下载/处理、后写库、失败回滚对象存储”的模式，保持并推广这种顺序。

**B. 测试从 pin 文件转向 pin 契约与公开行为**

1. 删除/合并以下类别中只 pin 内部结构的测试（迁移过程中已自然触碰到的优先处理）：
   - 只通过 `await import('@kobato/server/domains/...内部文件')` 调一个私有 helper 来测单行行为的
     `*.iso.test.ts`：把断言合并到所属域 `service.ts`/公开行为的测试中。
   - 对 db 原语内部 SQL 条件的 mock-builder 测试（如 `packages/db/tests/unit/sqlite/operations/` 下靠 `Proxy` 截获
     builder 方法名的测试）：保留真正有迁移/边界价值的 schema/列断言，其余优先改成对真实内存
     SQLite（`@kobato/db/tests/utils/integration-db`）断言查询结果——这类测试更短、更真实，且不怕重构 SQL builder 结构。
2. 测试 RPC/loader 边界用 Zod 桥接代替泛型强转：
   - `packages/server/tests/utils/rpc-call.ts` 的 `parseRpcJson` 改签名（破坏性改测试工具没问题，约 200 个调用点用
     codemod/分批迁移，或者**新增** `parseRpcWith(response, schema)` 并让旧 `parseRpcJson`
     委托它逐步替换直至删除旧签名）：

     ```ts
     export async function parseRpcJson<S extends z.ZodType>(response: Response, schema: S): Promise<z.output<S>>
     ```

     实现：顶层定义 `const rpcEnvelopeSchema = <T extends z.ZodType>(schema: T) => ...` 注意 **不能在函数体内调用
     `z.object` 吗？**——`zod/no-function-scoped-schema` 禁止函数内 `z.*()`！因此 `rpc-call.ts` 里顶层只定义
     `const envelopeBaseSchema = z.looseObject({ json: z.unknown() })`，函数内先
     `const parsed = envelopeBaseSchema.parse(await response.json())`，再
     `return schema.parse(parsed.json)`。这样完全符合 `no-function-scoped-schema`，零 `unsafeCast`，错误时给出清晰 Zod
     issue。

   - 调用方迁移示例（旧写法 `const x = await parseRpcJson<{ post: { id: string } }>(res)` 改为直接传对应契约 output
     schema，例如 `const x = await parseRpcJson(res, adminPostUpsertMetaOutputDto)`，然后直接 `x.post.id` 强类型可用）。
   - `packages/sdk/src/testing/stub-kobato.ts` 的 `loaderData` 同样改为接收可选 Zod schema 的
     `parseLoaderData(result, schema)`（或直接把测试改为读 `assertRecord` 字段后用具体字段断言，去掉
     `loaderData<Record<string, unknown>>` 泛型包装），最后删除旧 `loaderData<T>`。迁移时检查 `apps/sayaka/tests` 那 7
     个使用文件。

#### 4.4.3 M4 验收标准

1. `packages/db/src/sqlite/operations/` 中不再有函数在执行自己表之外的写操作（tag 同步、postSearchIndex
   删除、`postTagNameCondition` 均从通用 meta/entity 生命周期原语中移出到明确归属模块，并由 domain service
   在事务中编排）。
2. `entity-lifecycle.ts` 里不再有 `if (entityType === 'post')` 跨聚合副作用分支，也不存在
   `type SqliteTx = NodeSQLiteDatabase` 类型谎报。
3. `packages/server/src/infra/coerce` 已不存在（Mega Batch 5 已删）；`parseRpcJson` 旧的无 schema
   泛型版本已删除，调用方全部走 Zod schema 桥接；`loaderData<T>` 无 schema 版本已删除。
4. 全量 `fmt + lint + test + build` 通过，架构测试守护的是分层/方向/公开面而非旧文件名。

---

## 5. 常用核查命令（每轮快速自检用）

在项目根目录执行（注意 `rg` 找不到匹配时退出码为 1，不是错误）：

```bash
# 1. public controller 不得引用鉴权实现器（M1 后应为空）
rg "implementAuthed|implementAuthor|implementAdmin" packages/server/src/http/controllers/public

# 2. domain 层不得存在可选 viewer（M1 后应为空）
rg "viewer\?:" packages/server/src/domains

# 3. 跨域 import 公开面粗查（M3 后只允许 service.ts / query.ts / types.ts）
rg "from '@kobato/server/domains/[a-z]+/[a-z0-9-]+" packages/server/src/domains -o

# 4. SDK 浏览器公开面不得引用 Hono 服务端选项（M2 后应为空）
rg "KobatoHonoOptions" packages/sdk/src

# 5. 生产源码中的 unsafeCast 分布（应持续下降或保持已知框架边界）
rg "unsafeCast" packages/*/src apps/*/src

# 6. 残留旧域目录检查（M3 后以下目录均不存在）
ls packages/server/src/domains
```

快速静态检查（不跑测试）：

```bash
cd packages/api && pnpm exec tsc --noEmit
cd ../db && pnpm exec tsc --noEmit
cd ../server && pnpm exec tsc --noEmit 2>&1 | grep -v "markdown-it"
cd ../sdk && pnpm exec tsc --noEmit
```

全量验证链（后台运行，以日志末尾 `EXIT=` 为准）：

```bash
(pnpm run fmt && pnpm run lint && pnpm run test && pnpm run build) > /tmp/milestone-<name>.log 2>&1; echo "EXIT=$?" >> /tmp/milestone-<name>.log
```

---

## 6. 补充里程碑与范围修订（M4 扩展及 M5～M7）

> 本节是对前文第 0、3、4 节的正式修订与扩充，直接追加在文档末尾生效，后续 turn 读本文件时必须一并阅读本节。

### 6.1 立即生效的三处全局修订

1. **第 0 节“进度总览”末尾追加以下清单项**（M0～M4 原条目保留，其中 M4 的完成判定按 6.2 扩展后的范围执行）：
   - [ ] **M5 后台任务与批处理生命周期统一**：所有定时任务、周期
         flush、批处理器收敛到一个注册/调度入口；批处理只保留一套通用队列与 dead-letter 重放机制；关停顺序（停新任务 →
         排空批处理 → 关存储）集中管理；测试不再到处手工调 `flushXxx()` 等内部落盘。
   - [ ] **M6 管理端组件原语统一与设置表单去样板**：`apps/kobato/src/ui/design/components` 与
         `packages/sdk/src/document/ui` 两套平行 base-ui 原语合并为单一组件层（业务组件留在
         app）；`SettingsInput/Select/Switch/Checkbox/Combobox` 重复包装壳收敛；`useSettingsCard` 取消
         `toState/fromState` 字段改名，直接用原 section 嵌套结构。
   - [ ] **M7 审计发射与横切关注点统一**：审计事件从各 controller handler 散写改为统一声明点或领域事件发射；审计
         `action` 测试从“字符串字面量计数 pin”改为类型与文案映射完整性断言。
2. **第 3 节“防漂移硬条款”的作用范围扩展**：
   - 将该节中的字符串 `直到四个阶段里程碑全部完成之前一律如此`（以及所有指代“四个战役 / M1～M4”的约束表述）扩展为
     **M1～M7 全部完成之前**。
   - 补充条款：**M6（前端 UI/表单）和 M7（审计）在 M3（领域合并）和 M4（Runtime
     与事务）完成前不得作为独立批次开工**；它们允许顺手清理当前批次已经触碰到的组件/文件，但不许跨文件专门去改
     `catch {}` 块（全仓审计时 `src` 内有 105 处 `catch {`、分布 69 个文件，单独去改纯属高风险的噪声改动）。
3. **测试护栏的红线提醒**：
   - 新增的所有架构守护测试，**必须用正例探测断言守护测试本身有效**（参照 `server-layers.test.ts` 中 `probeSnippets` 对
     `bannedPatterns` 的写法：断言每条规则至少能匹配一个构造的违规字符串，防止正则写错导致永远 0 匹配假绿）。

---

### 6.2 M4 扩展范围：Runtime 依赖注入、配置统一与数据库生命周期收敛

> 本小节**取代并扩充**前文 4.4 节的范围：M4 不再只做“跨表事务上移 +
> 测试契约化”，而是把**跨表事务上移、依赖注入（消灭全局
> `CallbackSlot`）、配置/密钥单轨化、数据库与备份恢复生命周期收敛**放在同一个里程碑里一次做透。
> 原因：这四件事都在改“domain 函数的签名和依赖来源”。拆成四波做会让同一批 domain 函数签名被连续重写四次。

#### A. 已核实的现状病灶（实证）

1. **隐式全局依赖与可变单例**：
   - `packages/server/src/infra/shared-instance.ts` 在 `globalThis[Symbol.for('kobato.server.shared-instances')]` 上挂
     `Map<string, unknown>`，并通过 `CallbackSlot<T>`（`set/clear/has/require`）注入函数。
   - 审计时全仓 `src` 有 **49 处 `sharedInstance(` 调用、分布 15 个文件**（`auth/session-storage.ts` 的
     `sessionDbSlot`、`infra/db/job-run-recorder.ts` 的 db/notifier 双
     slot、`rate-limit.ts`、`cache/memory-store.ts`、`domains/storage/s3-migration.ts` 等）。
   - 测试污染直接写进生产模块：审计时生产 `src` 里有 **78 处 `__reset*ForTests` / `registerProductStateReset`、分布 23
     个文件**（例如 `domains/auth/setup-token.ts` 里的 `__resetSetupTokenForTests` 直接定义在 `src` 并注册到
     `infra/test-state.ts`；`test-state.ts` 的 `resetProductStateForTests()` 还用 `catch {}` 吞掉 reset 错误）。
2. **两套并行全局状态机制**：
   - `domains/auth/session-storage.ts`、`domains/backup/restore-machine.ts`、`infra/cache/memory-store.ts` 等用
     `globalThis` Symbol（跨 HMR 存活）；
   - `packages/server/src/floor/settings/snapshot.ts` 却用模块内普通 `let storage`（HMR 后随模块重置），并用
     `BOOT_ID + seq` 生成 revision 字符串。
3. **domain 层偷读全局 settings 快照，迫使测试塞满全局注入**：
   - 大量 domain 函数签名上没有 settings 参数，内部却直接 `requireSettingsSection('...')`
     读全局快照（已确认例子：`domains/comments/public-query.ts` 的 `latestComments` 内读
     `requireSettingsSection('sidebar', settings)` 和
     `requireSettingsSection('comments').comments.size`；`domains/comments/avatar.ts` 的
     `fetchAvatarImage`/`fetchAvatarByChain`/`resolveAvatarForEmail` 内读 `requireSettingsSection('siteIdentity')` 与
     `requireSettingsSection('comments')`）。
   - 直接后果：测试文件里遍布 `setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)`（如 `avatar.test.ts` 每个
     `beforeEach` 和 `withAvatarConfig` 都要重新写全局快照），测一个函数要先恢复整个站点的全局设置。
4. **配置双轨制**：
   - `process.env` 在 domain 层散落读取（审计时确认
     `domains/newsletter/signing.ts`、`domains/auth/csrf.ts`、`domains/auth/session-storage.ts`、`domains/analytics/geoip/lookup.ts`
     均直接引用 `process.env`），与 522 行的 `infra/config.ts`（`serverConfig`）和 DB settings 并存。密钥来源（CSRF
     secret、session secret、newsletter 签名密钥）分散，备份/轮换时容易失配。
5. **`bootstrap/db-lifecycle.ts` 越界做全局装配**：
   - 打开并迁移 SQLite 的同一文件里，连续调用
     `wireSessionStorageDb`、`wireJobRunRecorder`、`wireJobFailureNotifier`、`rescheduleGeoipUpdate`、`flipBrandingDrivers`（`bootstrap/db-lifecycle.ts`
     第 85～87 行附近）。开关数据库的代码被迫知道所有业务域的 wiring 细节。
6. **DB JSON 列缺 `$type` 声明导致下游猜类型**：
   - `packages/db/src/sqlite/schema/` 中除 `post.alias`（已在 Mega Batch 4 补 `.$type<string[]>()`）和
     `passkey.transports` 外，`content.body`、`content.imageSources`、`content.headings`、`config.ts` 的 `setting.data`
     与 `audit-log.details`、`one-time-token.payload`、`session.data` 都是 `mode: 'json'` 却没有
     `.$type`，导致读取方只能靠 `typeof x === 'string'` 或 Zod `.catch` 猜测。
7. **事务内类型谎报**：
   - `packages/db/src/sqlite/operations/content/entity-lifecycle.ts` 手写 `type SqliteTx = NodeSQLiteDatabase`（第 17
     行），而 drizzle 事务回调传入的 `tx` 并非完整 `NodeSQLiteDatabase` 实例；同时该文件内部硬编码
     `if (entityType === 'post')` 同步 `tag` / `post_tag` 表和 `postSearchIndex`，`entity-meta.ts` 里还放着依赖标签表的
     `postTagNameCondition`。

#### B. 目标设计

**1. 引入显式的 `AppRuntime` 与窄接口注入（严格不违反分层红线）**

- **类型放置位置**：`AppRuntime` 接口放在 `packages/server/src/infra/runtime.ts`（或 `bootstrap/runtime.ts`，优先
  `infra/runtime.ts` 以便 domain 引用窄类型而不依赖 `bootstrap`）。
  - **红线检查（必读）**：`server-layers.test.ts` 规定 **`infra` 不能 import
    `domains`/`http`/`render`/`bootstrap`**。因此 `infra/runtime.ts` 里只能引用来自 `@kobato/api/*`、`@kobato/db/*` 和
    `packages/server/src/infra/**` 的类型！
  - 若某个 runtime 成员需要引用 domain 类型（例如 `cache` 接口、scheduler 任务回调），就在 `infra` 中定义结构接口（例如
    `interface ScheduledTask { key: string; run(): Promise<void> }`、`interface SettingsReader { getSection<K extends SettingsSection>(section: K): SectionOutput<K> }`——注意
    `SectionOutput` 来自 `@kobato/api/floor/settings/types` 或对应的 zod schema 类型，属 `api` 包，允许 `infra` 引用）。
- `AppRuntime` 包含的依赖（按实际使用收敛，不搞巨型臃肿接口，domain 函数**只接收它用到的窄接口片段**）：
  - `db: Database`（读写 SQLite 的主连接；事务内通过 `db.transaction(tx => ...)` 传 `tx`，类型用 `DbExecutor`，见下）
  - `settings: SettingsReader`（只读接口，供 domain 读取配置）
  - `storage`：按 driver 获取存储后端的工厂（如 `backendFor(driver)` 对应接口）或媒体存取抽象，以 `infra/storage`
    现有类型为准
  - `tasks`：任务/定时器注册与句柄（M5 统一调度时补齐接口，M4 先预留或最小接口）
- **domain 函数改签名**：优先接收**窄参数**而不是整个 `AppRuntime` 大对象。例如：
  - 写操作需要 DB 和当前操作者：`savePostBody(db, actor, settings, input, mode)`（或内聚为一个领域服务工厂
    `createPublishingService({ db, settings })` 返回 `{ savePostBody(actor, input, mode), ... }` ——
    一个域选一个统一风格，推荐 **`createXxxService(deps)` 服务工厂**：domain 文件内部私有函数直接闭包引用 `deps.db` /
    `deps.settings`，导出函数签名极干净）。
  - controller 在模块顶层或请求处理中调用 `createPublishingService(...)`（由 `http` 边界从统一 runtime provider 取
    runtime 依赖；`http` 允许 import `infra` 和 `bootstrap` 的公开装配点，但禁止 import `bootstrap/start-kobato.ts`
    本身——`server-layers.test.ts` 禁止任何内部模块 import `start-kobato`）。
- **消灭生产代码里的 `__reset*ForTests` 与 `registerProductStateReset`**：
  - 测试不再共享进程级可变单例，而是每个测试（或每个 describe 作用域）创建一个独立的 runtime（带独立内存 SQLite
    `openDatabase(':memory:')` 或测试 engine）并传给被测服务。
  - 所有写死在 `src` 里的 `__reset*ForTests` 函数连同 `registerProductStateReset` 调用一起删除；`infra/test-state.ts`
    若最终为空直接删除。测试确实需要的局部状态清理放入测试自己的 `tests/utils/` 工厂闭包里，不外泄到生产 `src`。

**2. `floor/settings/snapshot.ts` 的正确归宿（防止撞 `floor` 红线）**

- **红线检查**：`server-layers.test.ts` 规定 **`floor` 不能 import
  `infra`、`domains`、`http`、`render`、`bootstrap`**。所以**绝对不允许**为了让 `floor/settings/snapshot.ts` 去读
  `infra/runtime` 而让它 import `infra/runtime.ts`！
- 处理方式：
  - `floor/settings/snapshot.ts` 保持**零依赖纯内存 holder**（只存当前快照值、提供同步读写与 revision 计数，删掉
    `BOOT_ID` 隐式复杂度若无需跨 chunk 持久，或者保留它作为启动到 runtime
    就绪前的快照槽——迁移期间保留兼容读取接口，逐步减少调用方）。
  - **新代码方向**：`domains/**` 一律不再 import `floor/settings/snapshot` 的
    `requireSettingsSection`/`getBlogSettingsBundleSync`，改为从入参（`settings` slice 或
    `SettingsReader`）获取。settings section 本身的纯读取默认值函数继续放 `api/floor/settings/getters` 或 domain
    本地，不依赖 server `floor` 全局态。
  - 由 `bootstrap` / `http` 边界把 runtime 里的 settings 注入 domain。迁移完成的判定用架构测试钉死（见 D 节）。

**3. 配置单轨化与密钥来源收敛**

- `process.env` 的读取只允许出现在 `infra/config.ts`、`bootstrap/` 入口、CLI/工具脚本与测试文件。domain、http
  handler、infra 内部模块（如 storage backend 工厂运行时部分）不再各自 `process.env.XXX`，统一从 config 对象或 runtime
  参数读取。
- 在 `infra/config.ts` 中明确拆清两类配置（类型与注释写清楚）：
  - 静态引导配置（端口、DB 路径、数据目录、静态密钥/加密口令解析结果）；
  - 默认值/兼容回退值（当 DB settings 尚未 hydrate 时的启动默认值）。
- 加密/签名密钥（newsletter `signing`、CSRF `csrf`、session cookie 签名）统一从启动解析出的 runtime secrets
  获取，保证备份加密密码、cookie 签名、newsletter 退订签名在重启与备份恢复后行为一致且来源唯一。

**4. 数据库生命周期与备份恢复收敛**

- 拆分 `bootstrap/db-lifecycle.ts`：
  - 底层只做“打开 SQLite + 执行迁移 + 返回连接/handle”；
  - runtime 装配函数（在 bootstrap 层新建专门的装配模块，如 `bootstrap/runtime-assembly.ts`）显式按依赖顺序组装
    `AppRuntime`：settings 仓储与 hydrate → identity（session secret/db）→ media（storage registry）→ publishing /
    engagement → 任务调度器注册。
- 备份恢复的 `reopenAfterSwap` 回调组合（目前测试里要手搓 `{ drain, prepareForSwap, reopenAfterSwap, complete }`）收进
  runtime 的一个生命周期方法（例如 `runtime.replaceDatabase(newHandle)`），由 runtime
  内部按固定顺序执行：暂停定时任务与新任务领取 → 排空批处理器 → 切换 DB handle → 刷新 settings 快照与 storage driver
  映射 → 恢复任务。测试不再需要伪造四五个空回调。

**5. 跨表事务上移与 `DbExecutor` 类型（原文 M4 内容按此细化）**

- 在 `packages/db/src/sqlite/database.ts` 导出 `DbExecutor`：用真实 drizzle 类型推导（如
  `type TransactionCallback = Parameters<Database['transaction']>[0]`，`export type DbExecutor = Database | Parameters<TransactionCallback>[0]`，实施时先在
  `packages/db` 跑 `tsc --noEmit` 验证回调参数推导准确），确保所有接受 `db: Database`
  的原子读写原语都能同时接受外部传入的 `tx`。
- 拆解 `entity-lifecycle.ts` 跨聚合副作用：
  - slug 唯一性校验与 `slug_registry` 读写放入独立的 slug 原语模块（只操作 `slug_registry`）；
  - 标签种子 upsert 与 `post_tag` 关联同步移到标签/taxonomy 原语模块；
  - 删除 `postSearchIndex` 移到搜索索引原语模块（`post-search.ts`）；
  - `entity-meta.ts` 的 `postTagNameCondition` 移入 post-taxonomy 或 publishing 查询条件模块。
- 由 `publishing` 域的服务方法在一个**同步** `db.transaction((tx) => { ... })` 里按序调用上述纯 DB 原语。**严禁**
  `db.transaction(async (tx) => ...)`（node-sqlite 事务回调内禁止 `await` 异步 IO）；bcrypt、远端拉取、图片处理、S3
  上传全在事务前完成，失败回滚补偿逻辑在事务外显式处理。
- 给 `packages/db/src/sqlite/schema/` 下所有 `mode: 'json'` 列补齐 `$type<T>()`：
  - `session.data` → 对应的 session 数据接口类型（注意 schema 在 `db` 包，`db` 不能 import `server`！所以 session 持久化
    JSON 的基础类型放 `db` 或 `api` 层共享，server 的 Zod schema 与它对齐；不要让 `db/schema/session.ts` 反向 import
    `server`）；
  - `setting.data` → `Record<string, unknown>`（settings 各 section 的具体类型在读取边界 Zod parse 后再窄化，不在 schema
    里伪造全知类型）；
  - `audit-log.details` → `Record<string, unknown> | null`；
  - `one-time-token.payload` → `unknown` 或具体的 token payload 类型（保持与写入方一致）；
  - `content.body` / `imageSources` / `headings`：若填 `$type`，必须同步在 domain 读取边界保留 Zod 校验（持久化 JSON
    属不可信边界，写 `$type<string[]>()` 只是声明列形态，读取时仍要 `safeParse`/`parse` 兜底，不能靠 TS
    断言裸读）。**原则：db 层只给确定写入形态的 `$type`，领域层边界校验照旧**。

#### C. M4 扩展的分批执行建议（避免一次改 500 个文件）

M4 扩展体量大，**明确拆成 4 个顺序子批次**，每个子批次独立 `tsc` 通过后跑一次全量四件套并提交：

- **M4.1**：`DbExecutor` 类型统一 + `entity-lifecycle.ts` 跨聚合写表拆解与事务上移到 `publishing` domain + JSON 列
  `$type` 补齐与读取边界 Zod 兜底。
- **M4.2**：建立 `infra/runtime.ts` 的 `AppRuntime` 与 `bootstrap/runtime-assembly.ts` 显式装配；先把
  `identity`（session/passkey/users）和 `settings` hydrate 改走 runtime 注入（删掉 `session-storage` 的 `CallbackSlot`
  全局 DB），跑通全量。
- **M4.3**：把其余域里的 `requireSettingsSection`/`getBlogSettingsBundleSync` 隐式全局读取改为参数或窄 `SettingsReader`
  注入（按域逐个替换，删测试里的 `setBlogSettingsBundleForTests` 样板），同步把 `process.env` 从 `domains/**` 清出。
- **M4.4**：清理其余 `sharedInstance`/`CallbackSlot`（job-run-recorder、rate-limit、cache、storage registry 等）与全部
  `__reset*ForTests`/`registerProductStateReset` 生产导出；把 `db-lifecycle` 的备份恢复切换收敛为 runtime
  生命周期方法；完成测试 `parseRpcJson`/`loaderData` 的 Zod 桥接替换（见 4.4.2 B 节）。

#### D. M4 扩展验收标准与新增架构测试

在 `apps/kobato/tests/arch/`（建议放进 `server-layers.test.ts` 或新增 `server-runtime-boundaries.test.ts` 并加入测试项目
include）新增以下守护并保证正例探测通过：

1. `packages/server/src/domains` 下禁止 import `floor/settings/snapshot`（原代码若有个别极难改的调用，先列进显式
   `TEMP_SETTINGS_SNAPSHOT_DEBT` 白名单数组并在 M4.3 结束时清零该数组为空）。
2. `packages/server/src/domains` 下禁止出现 `process.env`（含 `process['env']` 等绕法不需要过度防御，匹配
   `\bprocess\.env\b` 即可）。
3. `packages/server/src` 下禁止定义以 `__reset` 开头且以 `ForTests` 结尾的导出函数，禁止 import
   `registerProductStateReset`（M4.4 结束时生效）。
4. `packages/server/src` 中新增 `sharedInstance(` / `new CallbackSlot(` 调用必须为空（允许保留
   `infra/shared-instance.ts` 定义文件本身直到确认零引用后一并删除文件）。
5. `packages/db/src/sqlite/schema/` 中所有 `mode: 'json'` 列均带 `.$type`（用源码文本或 drizzle table
   元数据检查；若用元数据，注意 drizzle 内部 symbol 属性名随版本变，读 drizzle `.mapToDriverValue` 不可行时用源码
   AST/正则匹配列声明链，并在测试中 pin 具体列清单）。
6. 原文 M4 的跨表写表检查、无 `type SqliteTx = NodeSQLiteDatabase` 谎报、`parseRpcJson` 必须传 schema 全部通过。

---

### 6.3 M5：后台任务与批处理生命周期统一

#### A. 现状实证

- 三套定时机制并行：
  - `infra/job-registry.ts`（注册后台周期 job、`setJobHandleGetter` 取 DB、`job-run-recorder` 记运行历史）；
  - `infra/db/insert-batcher.ts` 的 `FlushLoop` 抽象类自己持有 `setTimeout`、`flushing` Promise、`paused`
    状态，并在构造函数里直接 `registerShutdownHook(this.shutdownHook, 100)`；派生类有
    `analytics/batcher.ts`、`analytics/pv-batcher.ts`、`analytics/env-beacon.ts`、`audit/batcher.ts` 四个，再靠
    `infra/db/batcher-registry.ts` 的 `initAllBatchers` / `resetAllBatchers` 集中手工收集；
  - 各 domain 下的独立 `*scheduler.ts`（`domains/audit/scheduler.ts`、`analytics/geoip/scheduler.ts`、token purge
    scheduler、webmention scheduler 等）各自管理 timer 并向多处注册。
- 测试与内部实现强耦合：`flushAuditLog` 在审计时被发现被 **39
  个测试文件**直接调用（`flushPageViews`、`flushAccessLog`、`flushTrackedEvents`、`flushDeviceEnvBeacons`
  同理），测试为了拿到刚写入的数据不得不 import 内部 batcher 的手动 flush 函数。

#### B. 目标设计

1. **唯一调度注册表**：扩展/收敛 `infra/job-registry.ts` 为 runtime 下的统一任务调度器（持有任务列表、timer 句柄、运行中
   Promise 集合与关停状态），所有周期任务（包括 4 个 batcher 的定时 flush）通过它注册。`batcher-registry.ts`
   不再单独维护一套并行生命周期。
2. **一个通用批处理器实现**：把队列缓冲、达到阈值触发、定时触发、并发去重（`flushing` 合并）、dead-letter
   落盘与重放抽成一个泛型 `BatchQueue<T>`（取代现在 4 个 batcher 里各自复制粘贴的队列/dead-letter/重放代码；`FlushLoop`
   里的暂停/排空逻辑并入 `BatchQueue`）。
3. **关停顺序固化**：统一由 runtime 的 `shutdown()` 执行：停止接受新定时 tick → `stopAllScheduledJobs` →
   排空所有注册队列（调用各队列的 drain）→ 关闭 DB handle（含 WAL checkpoint 由 `closeDatabase` 负责）。删掉
   `registerShutdownHook` 在构造器里各自为政抢 priority=100 的做法（shutdown hooks 只保留最顶层 server 关闭信号→调
   `runtime.shutdown()` 这一条链路）。
4. **测试统一排空接口**：测试断言“刚才写入的审计/统计已入库”时，调用统一测试工具
   `drainRuntimeTasks(ctx)`（封装排空全部已注册 batch queue），删除测试对具体 `flushAuditLog`/`flushPageViews`
   内部函数的 import；生产模块里纯粹只为测试导出而存在的 `flushXxx` 包装函数随之取消 `export` 或内联。

#### C. M5 验收标准

- `rg "registerShutdownHook" packages/server/src/domains packages/server/src/infra/db/insert-batcher.ts`
  零匹配（或仅保留最顶层 bootstrap 一处）。
- 新增一个周期任务只需在 runtime 装配处注册一次，不需要同时改 `job-registry`、`batcher-registry` 和 `test-state`。
- 39 个测试文件中不再直接 import `@kobato/server/domains/audit/batcher` 的 `flushAuditLog`（改调统一 drain
  helper）；全量测试与备份恢复/优雅关停测试通过。

---

### 6.4 M6：管理端组件原语统一与设置表单去样板

> 前置条件：M3、M4 已完成（避免与后端大改交织产生测试定位困难）。本里程碑聚焦 `apps/kobato` 与
> `packages/sdk/src/document`，按 3 个子批次独立全量验证提交。

#### A. 子批次 M6.1：合并两套 base-ui 原语

1. **实证**：审计时 `apps/kobato` 中 `@kobato/sdk/document/ui/*` 有 **259 处 import（150
   个文件）**，`@/ui/design/components/*` 有 **269 处 import（149 个文件）**，两者底层都是 `@base-ui/react` +
   `cva`。大量同一组件族两边各写一套（checkbox、radio-group、select、combobox、popover、separator、badge、field、switch
   等）。
2. **归属决策（遵守 `AGENTS.md` placement judgment）**：
   - 无业务语义、可被 `sayaka` 和 `kobato` 共享的纯 UI 原语统一归
     `@kobato/sdk/document/ui/<name>`；管理端特有的复合业务组件（`ConfirmDialog`、filter-bar、图片裁剪编辑器、上传进度组件、列表
     skeleton 等）留在 `apps/kobato/src/ui/`。
   - 合并时以**视觉/交互行为最接近当前调用方主流用法的那一份样式**为基准，把 `cva` 变体收敛成有限的语义档位（合并
     `xs-tight`、`iconSm`、`iconMd` 等泛滥的私有尺寸名为有限档位，或在原语上支持 `size` + `className` 覆盖）。注意：若
     `sayaka` 公开站点的视觉会变（颜色 token `bg-btn-primary-bg` 等映射到 sayaka 主题不同），**不要硬套管理端 class 到
     sayaka**——若两个 app 的主题 token 类名含义不同，原语只做结构与 base-ui 行为封装，视觉 token 用各自 CSS
     变量映射。动工前先读 `packages/sdk/src/document/ui/button.tsx` 与 sayaka 主题 token 定义确认兼容性；有分歧时保持
     sayaka 现有视觉快照测试不变为第一优先级。
3. **禁止 barrel**：合并后在 `packages/sdk/src` 和 `apps/kobato/src/ui/design/components` 都不能搞 `export * from`
   桶文件，消费方直接 import 具体组件文件路径（如 `@kobato/sdk/document/ui/checkbox`）。`sdk/src` 原有禁止 re-export 的
   `structure-conventions.test.ts` 照样生效。
4. 逐步把 `apps/kobato` 中对重复原语的 269 处 import 迁到统一原语模块，删除 `design/components`
   下对应的重复文件；加一条架构测试断言：`apps/kobato/src` 中凡是 `sdk/document/ui` 已提供的同名原语，禁止再从
   `@/ui/design/components/<同名>` import（白名单过渡期数组在 M6.1 结束时清零）。

#### B. 子批次 M6.2：设置表单去 `toState/fromState` 与包装壳

1. **实证**：40+ 个 `*Card.tsx`/`*Form.tsx` 调用 `useSettingsCard`（每个 50～80 行），`ContentPaginationCard.tsx` 把
   `source.pagination.posts` 改名成 `pagPosts` 再 `fromState` 映射回去，并手写重复
   `<SettingsRow label=...><SettingsInput {...form.register('pagPosts', { valueAsNumber: true })} /></SettingsRow>`；`SettingsInput/Select/Switch/Checkbox/Combobox`
   5 个壳组件被 38 个文件使用 53 次。`use-settings-card.tsx` 内部靠 `JSON.stringify` 比对 dirty 和 `setPathValue`
   字符串路径做字段回滚，共 453 行。
2. **目标改造**：
   - `useSettingsCard` 的 `form` 直接使用 section 自身的嵌套类型（`defaultValues` 为 section source 本身；注意前面 Mega
     Batch 4 的教训：**必须保留 `defaultValues` 非受控语义，不可改成受控
     `values`**，否则会触发输入焦点丢失测试失败；`DefaultValues<T>` 的条件类型边界允许保留集中 `unsafeCast`）。
   - 删除所有调用方的 `toState`/`fromState` 改名映射（若某个设置卡只想暴露子路径如 `source.pagination`，用可选参数
     `path: 'pagination'` 让 hook 内部用类型安全的方式定位子对象，或该卡直接管理子结构而提交时拼回
     `{ pagination: values }`）。
   - dirty patch 直接用 RHF 的 `formState.dirtyFields`（或保持现有的局部 diff，但比较基准变成原生 section 结构，不再经过
     `pagPosts` 中间层）递归提取有变更的嵌套路径值生成 patch；保留现有的串行队列 `chainRef`、字段回滚失败恢复和
     `registerFlush` 集成（这些有真实并发/竞态测试覆盖）。
   - 收敛 `SettingsInput` 等壳组件为少量组合原语（或直接让业务组件用 `FormField` 包装 RHF `register`/`Controller` +
     label/hint/error），减少 53 处重复样板。

#### C. M6 验收标准

- `apps/kobato` 对 `@/ui/design/components/<原语名>` 的平行原语 import 清零（文件已删除），统一从
  `@kobato/sdk/document/ui/...` 引入。
- 所有调用 `useSettingsCard` 的设置组件不再传 `toState`/`fromState` 纯字段改名函数（纯函数变换如字符串 trim
  可按需在提交处处理）。
- 设置页焦点保持测试（`socials-editor-focus.test.tsx` 等）、blur flush / 保存失败回滚 / dirty 判断测试全部通过；sayaka
  视觉快照测试无意外 diff。

---

### 6.5 M7：审计发射与横切关注点统一

> 前置条件：M1（统一 guard/契约 meta）和 M3（域合并完成）已完成。本阶段在 M5 之后或 M5 同期非冲突文件上独立成批执行。

#### A. 现状实证

- 审计事件几乎全在各 controller handler 末尾手写
  `recordAuditEventFromContext(context, { action, resourceType, resourceId, details })`：
  - 同文件重复（如 `fonts.controller.ts` 两次 `font_uploaded`、`backup.controller.ts` 多处
    `backup_restored`、tags/categories/friends 各自拼 `simpleEntityAuditActions`）；
  - `tags`/`categories` 的 upsert 中在 controller 算
    `id === undefined ? auditActions.created : auditActions.updated`，而真正写库成功与否发生在 domain 事务内；
  - `audit-action-vocabulary.test.ts` 用正则统计 `action:` 字符串字面量个数并 pin 死为 78，逼开发者为了避开计数而造
    `auditActions.created` 变量映射——映射本身有合理查表作用，但“数字面量个数 = 78”是脆弱的结构
    pin（改个写法就会误报，加新动作要先算常数）。
- 错误日志不规范：散见 `catch (e) { log.error('...', { error: String(e) }) }` 丢失 stack 与 cause。

#### B. 目标设计

1. **审计声明上移到契约 meta 或域服务统一钩子（二选一，优先契约 meta + 统一中间件）**：
   - 在 `packages/api/src/rpc/define-procedure.ts` 的 kobato meta 增加可选
     `audit?: { resourceType: string; action: AuditAction | ((input: unknown, output: unknown) => AuditAction | null); resourceId?: (input: unknown, output: unknown) => string | undefined }`（类型定义在
     `api` 包，用泛型推导 `input`/`output` 的精确类型，禁止为了写 meta 而用 `as`）。
   - 在 `packages/server/src/http/orpc-base.ts` 的 guard 链中实现一个 `auditEventMiddleware`：只有 handler
     正常返回成功结果时才记录审计（失败 throw `DomainError`/`ORPCError` 时不记录成功动作，严格保持与旧行为一致——注意像
     `author_invite_rolled_back` 这种**在 catch 特定 DomainError
     分支里专门记录失败/回滚事件**的场景属于例外，保留在显式业务分支里）。
   - 迁移顺序：先接好中间件并迁移 2～3 个简单域（tags、categories、friends）跑全量验证，再批量迁移剩余 controller
     中同构的 `recordAuditEventFromContext` 调用，最后 controller 层只剩少量复杂的失败/条件审计直写。
   - 审计上下文（`actorId`、`actorRole`、`ipAddress`、`userAgent`）继续从 handler context 统一提取（复用
     `buildAuditContext`），不在各 handler 重复拼 `details` 或手动 stringify id。
   - **注意 `audit-action-vocabulary.test.ts` 与 `admin-delete-miss-choreography.test.ts`**：
     - 迁移时检查 `admin-delete-miss-choreography.test.ts` 的正则匹配规则（原红线是禁止 controller 出现
       `if (!ok) { throw localizedOrpcError(... 'NOT_FOUND') }` 紧跟 `recordAuditEventFromContext`）；把“记录审计紧跟在
       controller 的 if-not-found throw 后”整体改成 domain 抛 `DomainError('NOT_FOUND', descriptorFor(...))` 或在 meta
       声明审计后，该正则本身不再命中；若该测试变成全仓恒不匹配的废测试，更新其探测样例或替换为“审计不在失败响应路径误发”的行为测试。
     - 把 `audit-action-vocabulary.test.ts` 的字面量计数 pin（78）改为真正有价值的断言：所有实际发射的 action
       值都属于契约 `AuditAction` 联合类型（TS 静态保证）且在 UI 审计日志展示文案表中有对应文案（i18n key
       存在性测试）。删掉“凑齐 78 个字符串字面量”的假护栏。
2. **顺带收紧错误日志序列化（不开独立批次）**：
   - 只在 M7 触碰到的 audit/controller 文件中，把 `String(e)` / `String(err)` 的错误日志参数改为直接传
     `error: e`（先确认 `infra/logger` 的序列化器对 `Error` 实例会输出 `message + stack`，读一下 `infra/logger.ts`
     确认字段约定后统一用约定字段名）。

#### C. M7 验收标准

- 常规 CRUD 成功审计不再由每个 controller handler 手写 `recordAuditEventFromContext` 重复块，由契约 meta /
  统一中间件发射；失败请求不误记成功审计（保留现有权限/失败审计测试全绿）。
- `audit-action-vocabulary.test.ts` 不再包含“`action:` 出现次数等于 78”的计数断言，改为覆盖所有 action
  的文案映射完整性检查。

---

### 6.6 全部里程碑的唯一推荐执行顺序

> 严格串行推进主里程碑，防止两条大改线同时改同一批 controller/domain 文件导致全量验证互相踩踏。

1. **M0** 基线盘点与 Mega Batch 5 收尾提交。
2. **M1** oRPC 受众归位（`public` 纯公开、`account` 登录自助、`admin` 管理）+ 契约 `access` meta + 消灭 domain `viewer?`
   可选权限参数（顺带引入必填 `Actor`）。
3. **M2** 内部 RPC 去 `{ kind, etag, payload }` 传输信封、ETag/Cache 归 HTTP 边界、sayaka `unwrap` 瘦身、Hono
   服务端中间件剥离出 `@kobato/sdk` 公共面。
4. **M3** 领域合并为 15 域（M3a publishing → M3b engagement & media → M3c identity 与跨域 `service.ts`/`query.ts`
   公开面收紧）。
5. **M4（扩展版 6.2）**：M4.1 事务与 `DbExecutor` → M4.2 Runtime 与 identity/settings 注入 → M4.3 domain 去全局 settings
   读取与 `process.env` → M4.4 清 `CallbackSlot`/`__reset*ForTests`、DB 生命周期收敛与测试 Zod 桥接。
6. **M5** 后台任务与批处理生命周期统一（依赖 M4 的 runtime 容器承载统一调度器）。
7. **M7** 审计发射横切统一（放在 M5 后或 M6 前，趁后端 guard/meta 刚建好时把审计收口，比 M6 后再回改后端文件更顺）。
8. **M6** 管理端 UI 组件原语统一与设置表单去样板（纯前端大块清理，放在后端架构全部稳定之后一次性推进）。

---

### 6.7 补充快速核查命令（对应 M4 扩展～M7）

```bash
# M4.2～M4.4 检查：domain 不得读全局 settings 快照与 process.env（M4.3 后应为空或只剩白名单数组内文件）
rg "floor/settings/snapshot" packages/server/src/domains
rg "process\.env" packages/server/src/domains

# M4.4 检查：生产代码中不应再有测试专用 reset 导出与 CallbackSlot 新实例
rg "__reset.*ForTests|registerProductStateReset" packages/server/src
rg "new CallbackSlot\(|sharedInstance\(" packages/server/src

# M4.1 检查：DB 事务回调不得写 async（node-sqlite 同步事务）
rg "transaction\(async" packages/server/src packages/db/src

# M5 检查：domain 与 insert-batcher 不应直接注册底层 shutdown hook
rg "registerShutdownHook" packages/server/src/domains packages/server/src/infra/db/insert-batcher.ts

# M6 检查：设计目录中重复原语的存量 import
rg "from '@/ui/design/components/(checkbox|radio-group|select|combobox|popover|separator|badge|field)'" apps/kobato/src

# M7 检查：controller 中残留的逐行审计写入数量（迁移时应单调下降）
rg -c "recordAuditEventFromContext" packages/server/src/http/controllers | wc -l
```

---

## 附录：M0 精确盘点表（基线 HEAD `bccc2bdb2` + Mega Batch 6 提交）

### 受众错配表

- 挂在 `public` 下但引用鉴权实现器的 controller：
  - `controllers/public/notifications.controller.ts`：`implementAuthed(notificationsContract)`，6 个
    procedure（`list`、`unreadCount`、`markRead`、`markUnread`、`thread`、`reply`）全部读取 `context.viewer.id` → **M1
    整体迁入 `account.notifications`**。
  - `controllers/public/comments.controller.ts`：分组使用 `implementPublic` 与
    `implementAuthed`（登录编辑自己的评论、删除请求、我的评论与公开读取/提交混在一个契约中） → **M1 评论域拆分归位**。
- `account` 下使用 `implementPublic` 的 controller（均合理，非错配）：
  - `account/auth.controller.ts`（登录/注册/OTP/密码重置前流程，本身面向未登录访客）；
  - `account/passkey.controller.ts`（passkey 登录 begin/finish 属未登录认证流程；注册/删除等已登录端点用
    `implementAuthed`）；
  - `account/setup.controller.ts`（首次安装 setup token 流程，安装前无用户）。

### 信封契约表

全部位于 `packages/api/src/contracts/public/content.ts`（对应 `rpc/public/content.ts` 同名 procedure），统一形状为
`contentNotModifiedSignalSchema`（`{ kind: 'not-modified', etag }`）与 `{ kind: 'ok', etag, listing | payload }`
的判别联合：

1. `contentHomeOutputSchema`（`public.content.home`）— `kind: 'ok'`, `etag`, `listing: homeListingPageLoaderDataSchema`
2. `contentPostsListOutputSchema`（`public.content.posts.list`）— `kind: 'ok'`, `etag`,
   `listing: listingPageLoaderDataSchema`
3. `contentSearchOutputSchema`（`public.content.search`）— `kind: 'ok'`, `etag`, `listing: listingPageLoaderDataSchema`
4. `contentPostBySlugOutputSchema`（`public.content.posts.bySlug`）— `kind: 'ok'`, `etag: string | null`,
   `payload: postDetailPayloadSchema`
5. `contentPageBySlugOutputSchema`（`public.content.pages.bySlug`）— `kind: 'ok'`, `etag: string | null`,
   `payload: pageDetailPayloadSchema`
6. `contentCategoriesListOutputSchema`（`public.content.categories.list`）— `kind: 'ok'`, `etag`,
   `payload: categoriesListPayloadSchema`
7. `contentArchivesOutputSchema`（`public.content.archives`）— `kind: 'ok'`, `etag`, `payload: archivesPayloadSchema`

消费侧：服务端 `http/controllers/public/content.controller.ts` 与
`http/pipelines/{home,listing,post-detail,page-preview,search}.ts` 组装信号信封；`apps/sayaka` 经
`src/server/unwrap.ts`（`unwrapListingPayload`、`unwrapDetail`、`streamDetailExtras`）拆解后由各公开路由 loader
消费。另：`public.feeds.*`、`public.images.*` 等资源接口也使用 `kind` 信封，M2 时按“真实业务多态（资源协商）vs
纯包装信封”区分处理。

### domain 权限参数清单（`viewer?` / 可选 `role?`）

- `domains/posts/mutations.ts`：`assertOwnPostOr404`、`canPreviewPostDraft`、`createPostMeta`、`updatePostMeta`、`deletePostMeta`、`restorePostMeta`、`unpublishPostMeta`、`savePostBody`、`loadPostDraftPreview`（`viewer?: ViewerIdentity`
  / `viewer?: ...`）→ **全部改为必填 `actor`**。
- `domains/posts/admin-query.ts`：`listPostsForAdmin`、`getPostDetailForAdmin`、`listPostRevisionsForAdmin`（`viewer?: ViewerIdentity`）→
  **后台读改为必填 `actor`**。
- `domains/images/admin-mutate.ts`：`requireEditableAdminImage`、`deleteImage`、`updateImageNote`、`recalculateImageThumbhash`（`viewer?: ViewerIdentity`）→
  **改为必填 `actor`**。
- `domains/music/mutate.ts`：`assertMusicEditableByViewer`、`deleteMusic`、`updateMusicMetadata`（`viewer?: ViewerIdentity`）→
  **改为必填 `actor`**。
- `domains/taxonomies/tags/service.ts`：`upsertAdminTag(db, input, viewer?: ViewerIdentity)` → **改为必填
  `actor`，显式保留 create/update 既有权限语义或按契约 matrix 明确**。
- `domains/pages/mutations.ts`：`canPreviewPageDraft`、`loadPageDraftPreview`（`viewer: { role: string } | undefined`）→
  **改为必填 `Actor`**。
- `domains/content/lifecycle.ts`：`RevisionLifecycle.assertAccess`、`canPreviewDraft`、`saveBody`、`loadDraftPreviewBySlug`（`viewer?: TViewer`
  / `TViewer | undefined`）→ **泛型参数改为非空 `TActor`（或纯公开读路径不接收 actor）**。
- `domains/audit/types.ts` 的 `AuditContext.viewer: { id: ...; role?: string } | null`
  是审计上下文的可空匿名观察者字段，不是跳过写操作鉴权的参数，保留 `role?` 不属于权限绕过。
