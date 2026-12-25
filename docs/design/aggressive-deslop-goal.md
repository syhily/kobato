# 激进去 SLOP 目标与完成判据（用户原文存档）

## objective

# 激进、全方位、无限循环去 SLOP 直到客观指标清零（Unbounded Aggressive Deslop Loop）

这是一个**全方位、破坏性的持续重构任务**：目标是让 Kobato
在类型安全、数据链路、状态所有权、错误控制流、模块边界与抽象质量上都接近零 SLOP。不设“做完 N
个迭代就自动收工”的软上限；既有种子已收官，现在进入**多维度轮换的激进迭代循环**，每一轮都消灭一类真实 SLOP
或拆掉一组平行链路，直到下方“客观零 SLOP 指标”全部归零且连续审计挖不到符合立项标准的新主题。

先读 `docs/design/autonomous-deslop-log.md`、`git status`、`git diff`、`git log --oneline -15` 和 `oxlint.config.ts`
恢复现场。跨 turn / 跨压缩记忆全部通过 `docs/design/autonomous-deslop-log.md` 维护。在台账第 1 节维护计数器：

- `- Aggressive-goal 已完成迭代计数：0`（每完成一个满足下述严格标准的真实源码迭代 +1，随 commit 提交）
- `- Aggressive-goal 当前客观指标基线`（首次执行第 0 步时实测并写入下方 8
  项指标的精确基线数字，此后每个迭代完成时更新对应数字与净变化，用数字证明 SLOP 在持续下降）

---

## 一、客观“零 SLOP”目标指标（用脚本/rg 实测，禁止凭感觉宣布完成）

在 `oxlint.config.ts`、全生产源码（`packages/*/src`、`apps/*/src`，不含
`tests/`、`build/`、`dist/`、`.react-router/`）以及测试树中追踪以下指标，最终目标为清零（括号内为少数确实属于框架物理边界的集中白名单上限，白名单文件必须逐文件列在架构测试中，新增文件即失败）：

1. **`oxlint` 类型安全规则从 `warn/off` 提升为 `error`，并让全仓违规清零**：
   - 把 `oxlint.config.ts` 中以下规则从 `warn`/`off` 提升为
     `error`（按子批次逐步收紧，每收一批把该批规则下的生产代码清零，不一次全开后硬修到卡死）：
     `typescript/no-unsafe-type-assertion`、`no-unnecessary-type-assertion`、`no-unsafe-assignment`、`no-unsafe-argument`、`no-unsafe-call`、`no-unsafe-member-access`、`no-unsafe-return`、`no-explicit-any`、`ban-ts-comment`、`consistent-type-imports`（如适用）；
   - 同时把 `warn`
     级代码质量规则评估收紧（`prefer-optional-chain`、`switch-exhaustiveness-check`、`prefer-readonly`、`restrict-plus-operands`、`no-unnecessary-type-conversion`、`no-unnecessary-type-parameters`、`no-misused-promises`、`no-floating-promises`
     已 error 保持）。
   - 最终 `oxlint` 配置下生产代码 `no-unsafe-*` / `no-explicit-any` / `ban-ts-comment` 为 0 error / 0 warning（含文件级
     `/* oxlint-disable */` 清零）。
2. **生产代码中的 `oxlint-disable` / `eslint-disable` 压制注释趋零**：当前生产树有数十处
   `// oxlint-disable-next-line ...`。目标：生产源码（`packages/*/src`、`apps/*/src`）中 `typescript(no-unsafe-*` /
   `typescript(no-explicit-any` / `ban-ts-comment` / `no-unused-vars` 相关的 disable 注释 **清零**；其余 disable（如
   `zod/no-dynamic-schema-value` 用于 `z.instanceof(Buffer)` 平台全局量）收敛到显式白名单，新增必须证明确为平台全局而非
   import 值。
3. **裸 `as` 类型强转与 `as unknown as X` 双重强转**：生产源码中 `as unknown as` / `as never` / `as any` 必须 **=
   0**；一般 `as Foo` 强转只保留在极少量真实框架类型边界（当前 `apps/kobato/src/ui/settings/shell/use-settings-card.tsx`
   的 `DefaultValues`、`section-path.ts`、`packages/server/src/http/contract-implementation.ts` 的 oRPC
   代理树、`packages/document` 的 Lexical 节点注册工厂），集中白名单文件数控制在 ≤ 12 个，其余文件裸 `as`（不含
   `import type`、`as const`）清零，统一由顶层 Zod schema `.parse()`/`safeParse` 或泛型推导桥接。
4. **平行业务错误与控制流暗号 = 0**：`ActionFailure`/`LocalizedHttpException`/`localizedOrpcError`（已清）保持
   0；不再有把对象/Response/配置塞进异常 `cause` 传递控制流的写法；不再有未声明的特殊 HTTP header 暗号；oRPC
   之外的业务读写都走声明过 `access` meta 的契约。
5. **数据源双轨清零**：管理端业务数据读取（不含纯一次性 auth action 提交）100% 从 TanStack Query cache 读取；不存在
   `clientLoader` 直接 `await orpc.*` 把返回值塞给 `loaderData` 再与组件 `useQuery` 混用的文件；不存在本地 `savedXxx`
   镜像 query cache 的设置卡片 state。
6. **模块级可变全局槽收口**：业务/domain 层模块级 `new Map`/`let` 可变单例缓存与 `Symbol.for('kobato...')`
   散落槽清零；跨 HMR 存活的状态统一由 `infra/dev-host-state.ts` 一个机制托管，白名单外 `Symbol.for(` 调用 = 0。
7. **零死代码 / 零孤儿契约 / 零数组壳假抽象**：所有导出的内部函数/类型都有真实调用方；`contracts/` 下每个 schema
   文件被契约或边界消费（孤儿检测架构测试保持全绿）；纯 `.map(fn)` 的数组包装导出壳清零。
8. **架构与分层护栏全绿**：禁桶文件 re-export（含单名 `export { x } from` 再导出）、`packages/*` 与 `tools/*`
   包内完整包路径 import（禁 `./`、`../`、`@/`、`@tests/`，唯一例外 `./+types/...`）、`apps/{kobato,sayaka}` 用
   `@/`、契约受众 `public→public, account→public/account, admin→public/account/admin` 且 admin 契约无 public
   access、`server-layers` 分层、`packages/server` 永不 import `@kobato/sdk`、sayaka 浏览器公开模块图不引 admin
   契约/`node:*`、SSR hydration parity 全绿。

---

## 二、推进顺序与首批强制路线图（做完立即进入 §三 的纯自主无限循环）

### 第 0 步（必须最先完成）：收尾当前未提交的限流批次 + 实测基线

1. 读当前工作区 diff（`infra/rate-limit.ts` 已加 `rateLimitKey`/`ipRateLimitKey` 并给 `tryKeyedRateLimit` 加了
   `rate-limit:` 前缀断言；`setup.controller.ts` 的 `verifyToken` 已改 `ipRateLimitKey`；`public-resources.ts` 有未清理
   import）。
2. 统一 `BucketRateLimiter.limit` 与 `tryKeyedRateLimit` 的 key 命名空间规则（对同一 scope+id 产出完全相同的
   key，消除一个内部加前缀一个外部加前缀的双轨）；统一 `rateLimitByIp` 与 `public-resources.ts` 的 IP 限流 key 走
   `ipRateLimitKey` 同一构造器；把测试里手拼 `'rate-limit:...'` 预填桶的地方改为调用生产同一 key helper。
3. 补行为测试：同一 IPv6 `/64` 下不同 IPv6 地址共享 `setup-verify` 限流桶并在超限后触发 429（修复 IPv6
   轮换绕过安装令牌限流的真实漏洞）。
4. 用脚本实测并写入台账 §一 的 8 项客观指标基线（精确数字 + 文件分布 Top 列表），加限流 key 架构护栏，跑全量链全绿后
   commit 并清空进行中槽位。此批次作为 **Aggressive-goal 迭代 #1** 计入计数。

### 首批已实证的 10 个高价值主题（依次优先消灭，不限制后续继续挖掘的数量）

完成 T2～T11（连同第 0 步即至少 11 个迭代）后，**继续进入 §三 的自主无限循环直到客观指标全部达标**，严禁做完 10
个就自行宣布完成。

- **T2（类型与 lint 护栏）：分批把 `no-unsafe-*` 规则收紧为 `error` 并消除源头强转（第一批）** 实测 `oxlint.config.ts`
  中
  `typescript/no-unsafe-type-assertion`、`no-unsafe-assignment`、`no-unsafe-argument`、`no-unsafe-call`、`no-unsafe-member-access`、`no-unsafe-return`
  当前全是 `'warn'`，`no-unnecessary-type-assertion` 是 `'off'`，这纵容了裸 `as` 靠 disable 注释存活。
  做法：先跑 `pnpm exec oxlint -c oxlint.config.ts --deny-warnings` 或直接临时把这批规则改为 `'error'` 跑 `oxlint`
  拿到真实违规清单（文件+行号），按包/目录分批消灭（外部 JSON 用顶层 Zod schema 桥接；内部对象用泛型推导、判别联合
  narrow、`satisfies`、映射类型推导）。本迭代至少把
  `no-unsafe-type-assertion`、`no-unnecessary-type-assertion`、`no-unsafe-assignment` 三条在生产代码中清零并提升为
  `'error'`（测试文件允许在测试 tsconfig 子配置或显式少量集中 shim 中处理，但优先用契约 schema 与
  `@total-typescript/shoehorn` 式类型安全工厂，不用 `as`），同步删光这些文件对应的 `oxlint-disable`
  注释。台账记录清零前后精确数字。护栏：提升后的 `oxlint` error 级规则本身就是全仓自动防复发机制，另加架构测试禁新增
  `oxlint-disable.*no-unsafe-type-assertion`（白名单除外）并内置正例 probe。

- **T3（B/F）：路由中直接 `orpc.*` 拉数据的 `clientLoader` 全量收进 TanStack Query 单缓存** 范围：`rg` 枚举
  `apps/kobato/src/routes/admin/**` 与 `editor/**` 中 `clientLoader` 内直接 `await orpc.*`
  拉业务数据的路由（dashboard、analytics/overview、analytics/mentions、posts/analytics、editor/post/analytics、security/sessions、security/audit-log、security/users/detail、me/profile、me/comments、me/sessions、library/branding、library/music/detail
  等约 12～13 个文件）及 `admin/layout.tsx` 的 `pendingCount`/`userCount`。
  目标：统一走 `orpcQuery.*.queryOptions()` + `queryClient` 预取/缓存，组件用 `useQuery`/`useSuspenseQuery` 读缓存，消灭
  `loaderData` 与组件 `useQuery` 双轨；query key 只来自 `orpcQuery`。
  兼容边界：数据 RPC 发出前必须完成权限检查（loader 内 `requireRoleFromBootstrap`），匿名跳
  `/admin/signin?redirect_to=...`、越权 403 不变；auth/signin、auth/setup 的 `clientAction` 登录/安装流程保持，页面
  URL、`meta`、`handle` 不变；URL search 排序/筛选参数语义不变。
  护栏：架构测试禁路由 `clientLoader` 内直接调用 `orpc.`（auth action 模块明确窄白名单），附正例 probe。

- **T4（E）：分页/排序/筛选输入契约原语统一，消灭 domain 散装 `clampLimit`/`clampOffset`**
  证据：`contracts/admin/{posts,pages,friends,tags,music,comments}.ts` 与 `contracts/account/comments.ts` 的
  `offset`/`limit`/`sortOrder` 约束各写各的（`music`/`tags` 的 `limit` 无 min/max/int，靠 `music/query.ts` 上限 100 和
  `media/images/admin-read.ts` 上限 200 两套不同 `clampLimit` 静默截断；`account/comments` 的 `offset`/`limit` 缺
  `.int()`）。
  目标：在契约 floor 建模块顶层 hoisted 静态分页 schema 常量（静态常量拼 shape，禁写动态 `.min(max)` 参数化工厂触发
  `zod/no-dynamic-schema-value`），统一 `offset`/`limit` 的 `.int()`/min/max 约束，删除 domain 本地
  `clampLimit`/`clampOffset`。业务上限差异（如 images 200 vs music 100）显式声明在对应契约 schema 中，domain
  不再二次静默截断。
  兼容边界：统一策略为“契约 Zod 边界校验，非法小数/负数/超上限返回 400 validation
  error；合法值与默认值不变”，写入台账并同步更新受影响的契约/domain 测试。
  护栏：架构测试禁 domain 内定义本地 `clampLimit`/`clampOffset` 函数，断言相关契约引用共享分页 schema，附正例 probe。

- **T5（F）：5 个 `filter-fields` 的 URL 编解码与文本/状态筛选原语去重**
  证据：`ui/{comments,posts,audit,account,pages}/filter-fields.ts(x)` 共约 893 行；`TextFilterValue` 在
  `filter-bar/text-filter.ts` 与 `comments/filter-fields.ts` 重复声明，`parseTextFilter`/`isTextFilterOperator`
  重写已有函数；`posts`/`pages` 重复 `STATUS_OPTIONS` 与 `deriveStatusFields`；多处手抄 `new URLSearchParams` 编解码。
  目标：在 `filter-bar/` 下提供数据驱动的 URL 筛选编解码构造器（字段描述符声明参数名、解析 pill、写回 params、label
  生成），统一 `posts`/`pages`/`account`/`comments` 的 `fromSearch`/`toSearch`；共享
  `TextFilterValue`/`parseTextFilter`（删 `comments` 内重复定义）；提取 posts/pages 共享状态选项与
  `deriveStatusFields`。
  兼容边界（逐条加测试 pin）：posts `hidden→unlisted` 兼容映射、`status=all` 省略、`pageKey` vs `entity`
  参数名、`q`/`match` 与 `date`/`dateOp` 编码、`account` 只写 `q` 不写 `match`、`comments` 重建
  URLSearchParams（丢弃无关参数）而 `account`/`posts` 基于 `currentSearch` 保留无关参数——全部用构造器显式选项表达，外部
  URL 行为不变。
  护栏：架构测试禁 `filter-fields.ts*` 内出现 `new URLSearchParams`、本地 `interface TextFilterValue`、本地
  `function parseTextFilter`，附正例 probe。

- **T6（F）：localStorage / sessionStorage JSON 边界统一用顶层 Zod schema 桥接** 证据：`AdminMusicPlayerFloat.tsx`（手写
  `'x' in parsed`）、`editor/use-focus-mode.ts`、`editor-shell/drafts/draft-store.ts`、`filter-bar/text-filter.ts`、`filter-bar/date-filter.ts`、`sdk/src/document/ThemeProvider.tsx`
  各自手写 `JSON.parse`+try/catch 或盲信字符串。
  目标：在 `packages/sdk/src/browser/` 提供一个做真实边界解析的轻量工具（统一 try/catch + `schema.safeParse`，返回
  `z.output<S> | null`），上述 JSON 读写全部收敛到模块顶层 Zod schema（播放器坐标用
  `z.object({ x: z.number().finite(), y: z.number().finite() })` 等）；`ThemeProvider` 主题用 Zod enum 校验。纯
  `'1'/'0'` 非 JSON 布尔标记保持字符串比较。
  兼容边界：storage key 字符串与已存数据格式不变；损坏 JSON 回退默认值不变。
  护栏：架构测试禁消费 `localStorage`/`sessionStorage` 的文件出现裸 `JSON.parse(`（统一 storage 工具文件除外），附正例
  probe。

- **T7（E）：Row → DTO 手写投影与 `.map()` 数组壳削减，类型由契约推导** 证据：server domains 20+ 个手写 Row→Wire mapper
  与数组壳（`webmentions/projection.ts` 同时维护 `asAdminWebmentionWire`、字段子集重复手写的 `asPublicWebmentionWire` 和
  3 个只做 `.map(fn)` 的数组包装；`friends/service.ts` 的 `toPublicFriend`/`toAdminFriendDto`；tags/categories/fonts
  手写 1:1 interface）。
  目标：删纯 `.map()` 数组壳函数（调用方直接 `.map(singleMapper)`）；合并字段子集 mapper（公共映射一处生成，公开版按契约
  schema 投影）；1:1 DTO interface 改由契约 `z.output` 推导（或契约 schema 由类型 `satisfies`
  锁定等价）。禁引入多层工厂-注册表假抽象。
  兼容边界：wire 字段名、`id` number→string、Date→ISO、null 处理逐字段不变。
  护栏：测试中对这些 mapper 输出跑契约 Zod schema `.strict()` 或键集合严格比对；已删壳函数名进架构测试禁回流清单（含正例
  probe）。

- **T8（B）：`globalSlot` 与 `Symbol.for` 全局可变槽收敛到统一运行态持有机制**
  证据：`globalSlot(Symbol.for('kobato...'))` 散落 6 处（`rate-limit` windows、`geoip/lookup` readerCache、`geoip/paths`
  pathState 两槽靠手动调 `resetGeoReader` 同步、`s3-migration` migrationState 藏 domain
  顶层且含测试注入字段、`trace/sqlite`、`query-diagnostics`），与 `infra/dev-host-state.ts` 并存。
  目标：把跨 HMR 存活状态统一收敛到 `dev-host-state.ts` 的单一键控注册机制；合并 geoip `pathState` 与 `readerCache`
  为连贯运行态对象（路径变更内部自动失效 reader 缓存，去掉手动调 `resetGeoReader` 的隐式契约）；`s3-migration`
  可变运行态移到 infra 运行态模块，domain 显式读取。
  兼容边界：进程内限流计数行为不变、S3 迁移并发锁与测试注入口语义保持（内部函数位置/签名可破坏并同步改完所有调用方）。
  护栏：架构测试限制 `Symbol.for(` 只允许出现在 `dev-host-state.ts`（及确证的原生 addon 绑定极窄白名单）内，附正例
  probe。

- **T9（契约/E）：`fallbackMessage` 退出 wire 错误负载，巨型 i18n 目录按域拆分组合** 证据：`contracts/primitives.ts` 的
  `errorMessageDescriptorSchema` 强制 `fallbackMessage` 必填上 wire；后端 `descriptorFor` 每次为构造它去英文 catalog
  format；`floor/i18n/messages/ui/{en-US,zh-CN,zh-HK,zh-TW}.ts` 四个文件各 3300+ 行强绑同一巨型 `UiMessages`。
  目标： ① 后端 `descriptorFor` 不再为了发 wire 而 format 英文 `fallbackMessage`（优先从 wire 中移除该必填字段或改
  optional 且不再发送；前端消费处统一用本地 `t(messageKey, params)` 或已有本地化 `message` 字段），wire `message`（按
  locale 本地化后的文本）、`code`、`messageKey`、`params` 不变；同步更新全部生产消费方与测试断言。 ② 将 4 个 3300+
  行目录按业务域拆成领域模块（每个模块导出该域对象片段），`en-US.ts` 等主文件只做 `{ ...a, ...b }` 对象组合（禁
  `export { x } from`），对外导出名 `uiMessagesEnUS` 等及每个 message key 的字符串值逐字节不变（用拆分前后全 key JSON
  快照哈希测试证明零漂移）。
  护栏：架构测试断言主 i18n 文件行数 < 400 且不含数百条字面量 key、`descriptorFor` 不再 format 英文兜底，附正例 probe。

- **T10（C）：出站请求守卫与 SSRF / 内网 IP 判定单一来源** 证据：`infra/observability.ts:44` 自行组合 `isPrivateIp`
  与协议判断，`api/floor/auth/network.ts` 与 `infra/safe-fetch.ts` 已有相关逻辑；`avatar.ts` 自建
  `safeFetchAvatar`、`webmentions/*` 和 `render/og/render.ts` 各自组装 `safeFetch` 参数与 URL 前缀判断。
  目标：梳理并统一内网/私有 IP 判定唯一入口到 `api/floor/auth/network.ts`（删除 `infra/observability.ts`
  等处的平行判断逻辑），把 `safeFetch` 的业务策略差异显式参数化而非散落字符串判断。对 `daily-quote.ts` 等硬编码
  `http://` 上游 URL 先核实上游协议要求并记录台账，无证据不盲改协议。
  兼容边界：合法请求（含内网 self-hosted OpenObserve、loopback 镜像、站内相对封面）放行结果与 SSRF 防护强度只增不减。
  护栏：架构测试/单测禁业务代码自行实现私有网段判定或绕过 `safeFetch` 直连外部 HTTP，附正例 probe。

- **T11（B）：消除 infra 层偷读全局 settings 快照与请求 `context.settings` 的双源** 证据：M4.3 已让 domain 显式接收
  settings，但 infra 层仍多处直接调
  `getBlogSettingsBundleSync()`/`getBlogSettingsSnapshotSync()`：`infra/cache/registry.ts:181`（桶
  prefix/TTL）、`infra/rate-limit.ts`
  `readBucket`、`infra/job-timing.ts:80`、`infra/cache/buckets.ts`、`infra/email/translator.ts`。请求 handler 用
  `context.settings`，infra 读全局快照，当请求上下文覆盖 settings（或测试注入 bundle）时两者分叉。
  目标：把 infra 对 settings 的读取收敛为显式的 settings reader / 运行时注入接口，由 bootstrap
  统一接线（`settings-holder` 作为唯一快照真源，`cache`/`rate-limit`/`job-timing`/`email` 等通过该唯一 reader
  读取，消除旁路二次读取或独立缓存 settings 字段的 Map）；清理 `runtime-assembly.ts` 中重复包 `createSettingsReader`
  又直接调 `getBlogSettingsBundleSync()` 的混用。
  兼容边界：生产配置热更新即时生效、限流桶/缓存桶配置值不变；测试中 `setBlogSettingsBundleForTests` 与 settings
  注入统一走同一真源。
  护栏：架构测试限制 `getBlogSettingsBundleSync`/`getBlogSettingsSnapshotSync` 直调只允许在 settings-holder/bootstrap
  接线白名单文件内，附正例 probe。

---

## 三、完成首批后的纯自主激进无限循环（直到零 SLOP 指标达标才停）

完成 T1～T11 后，若 §一 的 8 项客观零 SLOP 指标尚未全部达标，**必须继续 Loop 不得收工**：

1. **轮换审计维度 A～F**（写入台账轮换计数表，连续两次不得选同一细分点，优先选当前指标离零最远或还没挖透的维度）：
   - A 跨层传输与控制流暗号：异常 `cause` 藏对象、特殊 header 非 HTTP 语义、字符串魔法 key/路由匹配、`Symbol` 或
     monkey-patch 绕过框架、domain/controller 引用 client 序列化。
   - B 状态所有权与缓存双源：模块级可变变量 vs DB、内存缓存失效与 DB 更新脱节、`useEffect` 手写订阅竞态（改用 query/外部
     store 订阅）、settings/blogSettings 全局读取旁路。
   - C 鉴权/安全边界与隐式信任：域函数信任传入的 `userId`/`authorId` 未由 `Actor` 推导、权限检查只在 controller
     而域函数裸露被其他域绕过、路径/SSRF/上传校验多份实现规则不一致。
   - D 假抽象、镜像双胞胎与错误放置层：只差几个字段的平行模块各自维护完整 CRUD、`sdk`/`api`/`document`/`server`
     边界互渗、只有 1 个调用方却拆成工厂+注册表+执行器的过度抽象、infra 代码塞在 `domains/` 或反向。
   - E 数据模型与序列化冗余：Row→Domain→Wire 三份同构 interface 手抄映射、手写重复的分页/排序/filter
     parser、跨包重复定义同一 wire 字面量联合类型。
   - F 前端契约与类型现代化：受控表单字符串拼接手写 state（收敛到 RHF+zodResolver/schema）、`useEffect` 里手动 promise
     竞态、`localStorage` 未校验、URL 参数编码散落、`useMemo`/`useCallback` 无意义包裹或 ref 镜像 state（`useRef` 镜像
     state 造成的渲染期读写）。
     也可以用静态脚本挖更深的类型与复杂度 SLOP：圈复杂度/单文件 >1500 行巨型模块（如 `en-US` 拆完后剩余
     `domains/*/mutations.ts` 超千行者按职责内聚拆分）、`Promise` 手动 deferred/`new Promise(resolve => ...)` 包装 async
     函数的“async 包 Promise”反模式（全仓 `rg "new Promise"` 检查能直接用 async/await
     简化的）、`try { ... } catch (e) { throw e }` 或只 log 后原样 rethrow 的无意义 catch 块。
2. **立项标准**：必须有具体文件路径、行号与调用链实证，且满足“同一职责两条以上平行链路 / 隐式状态源 / 错误抽象跨层 /
   hack 绕框架 / 类型强转绕过边界”之一。每轮选 1 个大主题在 1～2 个子批次内彻底收口，拒绝只改 5
   行凑一轮。先写进台账再动手。
3. **每次删除坏模式必补自动防复发护栏**（oxlint 规则提升为 error、架构测试含正例 probe、或类型层面使其无法编译）。

---

## 四、不可违反的工程纪律（全程适用）

1. **Import 与架构红线**：`packages/*`、`tools/*`（含 tests）包内一律 `@kobato/...` 完整包名路径，禁
   `./`、`../`、`@/`、`@tests/`（唯一例外 `./+types/...`）；`apps/kobato`、`apps/sayaka` 内用 `@/`。禁桶文件
   re-export（含单名 `export { x } from`）；契约受众方向
   `public→public`、`account→public/account`、`admin→public/account/admin` 且无孤儿契约；遵守
   `server-layers`；`packages/server` 永不 import `@kobato/sdk`；sayaka 浏览器公开模块图禁引 `apiContract`/admin
   契约/`node:*`；SSR hydration-safe（lazy fallback 必须与 resolved 结构一致）。
2. **类型与 Zod**：外部与持久化 JSON 在边界用**模块顶层** Zod schema 解析为 `z.output` 强类型；禁裸 `as`（仅上述指标 3
   白名单边界集中 `unsafeCast`）；不造薄包装 helper 或假类型谓词；遵守
   `zod/no-function-scoped-schema`、`zod/no-dynamic-schema-value`、`zod/prefer-string-schema-with-trim`、`curly`、`unicorn/no-await-expression-member`；禁全仓
   `oxlint --fix`。
3. **测试观与隐私契约**：外部行为契约（公开 URL、HTTP 状态码/缓存头/ETag/Range、权限边界结果、脱敏规则、wire
   业务字段）保持；内部结构 pin（测私有 helper、手拼内部 key、pin
   旧壳函数或旧文件路径）改写为公开行为断言或删除。已知禁区：`mailFailedRolledBack` 不含 `params` 是脱敏契约；RHF
   `useForm` 必须非受控 `defaultValues`（禁改 `values` 防焦点丢失）；node-sqlite 事务回调禁 `async`。
4. **验证与提交节奏**：
   - 里程碑内部允许 1～2 个可独立编译的子批次。中途只做秒级
     `tsc --noEmit`（`pnpm exec tsc --noEmit -p <pkg>/tsconfig.json`，过滤已知
     `markdown-it`/`virtual:kobato-route-warmup` 噪音）与聚焦 `oxlint`。
   - **每次启动全量四件套前，必须先跑 `pnpm exec oxlint -c oxlint.config.ts`（约 12 秒）确认
     `Found 0 warnings and 0 errors`**（收紧规则期间则按该子批次已设为 error 的规则无新增 error、且无 warning），避免
     typegen/测试空转。
   - 攒够一个大主题闭环后跑一次全量链（严禁拆成频繁小测试跑全量）：
     `(pnpm run fmt && pnpm run lint && pnpm run test && pnpm run build) > /tmp/aggressive-<序号>-r<轮次>.log 2>&1; echo "EXIT=$?" >> /tmp/aggressive-<序号>-r<轮次>.log`
     后台运行期间绝不改源文件，用 `TaskOutput`（正 timeout，超时后继续正 timeout 等待直到完成，不反复结束
     turn）等它出结果。以日志末尾 `EXIT=0`、`Test Files ... passed`、`Found 0 warnings and 0 errors` 为准（工具
     exit_code 会被末尾 echo 掩盖）。全绿后立即更新台账并 commit（未再改源码可用 `git commit --no-verify`），不
     push。每次全量失败无论修复与否都要如实记入台账。
5. **止损回退**：同一子批次连续 3 次全量链失败且失败数未明显收敛时，立即停止硬修，用 `git checkout -- <本次改动文件>` /
   `git clean -fd <本次新建目录>` 回退未提交改动（严禁 `git reset --hard` 或改已 commit
   历史），把失败根因和暴露出的约束写进台账“已否决/延期候选”，换切分方式重做或换下一候选。
6. 改动涉及 `AGENTS.md` 已述约定时同步更新 `AGENTS.md`。

## completionCriterion

这是一个长期激进目标，只有**同时满足以下全部客观条件**才允许调用 `UpdateGoal complete`，**不得以“已完成 T1～T11
或已达某个迭代数”为由提前 complete**：

1. `docs/design/autonomous-deslop-log.md` 台账完整记录每一步迭代，`- Aggressive-goal 已完成迭代计数` ≥ 11（第 0 步 +
   T2～T11 全部完成），且每个计入迭代都有全量四件套 `EXIT=0` 日志、已 commit 记录与自动防复发护栏；
2. **零 SLOP 客观指标达标**（在台账记录实测脚本命令与输出证据）：
   - `oxlint.config.ts` 中
     `typescript/no-unsafe-type-assertion`、`no-unnecessary-type-assertion`、`no-unsafe-assignment`、`no-unsafe-argument`、`no-unsafe-call`、`no-unsafe-member-access`、`no-unsafe-return`
     全部为 `'error'`，且全仓（含测试）lint 结果为 0 warnings 0 errors；
   - 生产源码（`packages/*/src`、`apps/*/src`）中
     `as unknown as`、`as never`、`as any`、`@ts-ignore`、`@ts-expect-error`（除生成文件 `.react-router` 外）以及针对
     `typescript(no-unsafe-*` 的 `oxlint-disable` 注释全部为 **0**；
   - 生产源码中除台账登记并经架构测试 pin 的 ≤12 个集中框架边界白名单文件外，其余文件无裸 `as Foo` 类型断言（不含
     `as const` 与类型导入断言）；若剩余白名单外仍有零散 `as` 但确属 TS
     无法表达的泛型构造边界，必须在架构测试里以精确文件白名单（文件数 ≤
     15）固定，且白名单数量自基线起已大幅收敛（至少减少 60%）并有逐一说明；
   - 域内/infra 散装 `Symbol.for('kobato` 槽仅在 `dev-host-state.ts` 与白名单原生绑定文件内，T11 的 infra 层散装
     `getBlogSettingsBundleSync`/`getBlogSettingsSnapshotSync` 直调清零；
3. 在 T1～T11 完成且上述类型/状态指标已达标后，**又额外完成过至少 2 轮基于
   §三 的纯自主挖掘迭代**（即从台账“已完成主题”里未被 T1～T11 覆盖的新主题立项并完成全量验证 commit），证明进入自主 Loop
   后仍能消灭新 SLOP；若这 2 轮自主挖掘中某一轮经全面 `rg` 审计（覆盖 A～F
   六维并给出扫描命令与结果摘要写入台账）确认没有任何满足立项标准的主题，且 §一 的其余指标（死代码、数组壳、错误类、DTO
   双轨）均为零，也可不再强凑第 2 轮；
4. 最后一次完整 `pnpm run fmt && pnpm run lint && pnpm run test && pnpm run build` 全部通过（测试 0 失败，lint 0
   warnings 0 errors，日志末尾 `EXIT=0`），`git status` 工作区干净，全部变更已 commit 未 push。任何一条不满足严禁调用
   `UpdateGoal complete`。
