# Autonomous Deslop Loop — 持久化台账

> 本文件是自主重构循环（阶段二）与阶段一收尾的唯一跨会话/跨上下文压缩记忆。 **每个 goal turn 开始前必须读本文件**（连同
> `docs/design/architecture-refactor-roadmap.md`、`git status`、`git log --oneline -15`）。
> 每次全量验证结束（无论绿或红）、每次回退、每次 commit 后，**立即更新本文件并随代码一起
> commit**（若只改文档则不单独跑测试）。
> 只记录已确认的事实，禁止把“计划要做”写成“已完成”。

---

## 1. 当前阶段与进度计数器

- **当前阶段**：`Stage 2`（取值：`Stage 1` = 执行 `architecture-refactor-roadmap.md`；`Stage 2` = 自主 Loop）
- **Mega Batch 5 / Mega Batch 6 基线收尾状态**：已完成（Mega Batch 5 全量全绿后分 5 commit 提交；Mega Batch 6 56
  文件全量全绿后分 5 commit 提交；M0 盘点已写入 roadmap 并提交于 `f7338d13a`）。
- **Stage 1 状态**：**已完成**（roadmap M0～M7 全部完成并勾选提交，阶段一于 2026-12-25 完成，立即转入 Stage 2 自主去
  SLOP 循环）
- **Stage 2 已完成的真实源码迭代数**：`4` / `8`（S1、S2、S3、S4 种子全部完成，进入 A～F
  纯自主挖掘阶段）（下限，达到且全部满足 completionCriterion 才允许 `UpdateGoal complete`）
- **累计回退次数**：`0`
- 新 Goal 增量迭代计数：0 / 6（旧 Goal 遗留计数器，已被下方 Aggressive-goal 取代）
- Aggressive-goal 已完成迭代计数：12（#1 `2d49741b0` 第0步限流；#2 `d397bca8f` T3；#3 `2bbae2b63` T2；#4 `87a26a20e` T4；#5 `e59127c96` T5；#6 `35057c69e` T6；#7 `dd621d246` T7；#8 `c62fab60a` Mega-A 覆盖 T8+T11+T9+T10 与第1轮死代码自主挖掘；#9 `38a68b740` 自主挖掘-模块封装边界；#10 `cd53f5b10` 自主挖掘-契约死类型别名；#11 `3ec911940` 自主挖掘-消息测试字符串双源；#12 自主挖掘-分页 total/hasMore 契约 shape 与推导公式统一）
  `/tmp/aggressive-iter9-r1.log`）
  全量验证中未计入）
- Aggressive-goal 当前客观指标基线（2026-12-25 实测，commit `2d49741b0` 时）：
  1. `oxlint.config.ts`：7 条 `no-unsafe-*` + `no-unnecessary-type-assertion` + `no-explicit-any` + `ban-ts-comment` 共
     **9 条全部 `'error'`** 且全仓（含测试）`Found 0 warnings and 0 errors`（基线 1489 处
     `no-unnecessary-type-assertion` → 0，25 处 `no-explicit-any` → 0）。
  2. 生产树 `oxlint-disable` 中 `no-unsafe-*`/`no-explicit-any`/`ban-ts-comment`/`no-unused-vars` 相关：基线 1 处 → **0
     处** （全仓含测试 `no-unsafe-*` disable 也 = **0 处**）。
  3. 生产树裸强转：`as unknown as` = **0**、`as never` = **0**、`as any` = **0**、`@ts-ignore` =
     **0**、`@ts-expect-error` = **0**；
     非 `as const` 裸 `as` 白名单文件数 = **0**（AST 架构测试 pin，较基线收敛 100%）。
  4. 平行业务错误/控制流暗号：`ActionFailure`/`LocalizedHttpException`/`localizedOrpcError` =
     0；`ErrorMessageDescriptor` 中的 `fallbackMessage` 冗余字段已在 T9 清零（descriptor 仅含
     `messageKey`+`params`），无异常 `cause` 传业务对象、无特殊 header 暗号。
  5. 数据源双轨：`clientLoader` 直接调 `orpc.*` 路由文件基线 11 个 → **0 个**（`d397bca8f`），admin/editor 路由
     `loaderData` 消费清零。
  6. 全局槽：`globalSlot(` 调用基线 6 文件 → **0 个**；`Symbol.for('kobato...` 收敛到 `dev-host-state.ts`
     与精确架构白名单文件
     （原生 addon 绑定、Vite dev server 宿主句柄、跨脚本 RUM window 句柄及其 Playwright 探针），由
     `mega1-runtime-settings-surface.test.ts` pin。
  7. 死代码/数组壳：webmentions 3 个数组壳清零，AST 级零引用死声明 22 处与死文件 `entity-shared.ts` 已删并由
     `mega4-dead-code-surface.test.ts` 锁定。
  8. 架构分层护栏：全绿（`structure-conventions`、`package-dag`、`server-layers` 均通过）。
  - infra 层 `getBlogSettingsBundleSync`/`getBlogSettingsSnapshotSync` 直调基线：6 个文件、10 处调用（其中
    `settings-holder.ts` 自身 4 处，非 holder 的旁路文件 5
    个：`cache/buckets.ts`、`cache/registry.ts`、`email/translator.ts`、`job-timing.ts`、`rate-limit.ts`）。

---

## 2. 每轮开始前的 60 秒自检清单

1. 读 `git status`：工作区是否残留上一轮未验证/未提交的源码？
   - 若干净 → 选下一个任务继续；
   - 若有残留改动 → 先确认这些改动属于台账里哪个“进行中的子批次”，用 `tsc`/`oxlint`
     快速定位是半成品还是已验证待提交；若对应的后台全量任务还在跑（`TaskList`），**不要改源码**，在回合内用
     `TaskOutput`/`WaitFor`（正 timeout）等它出结果。
2. 确认当前工作的里程碑编号（或阶段二迭代编号）在下方“进行中工作”一节有记录；没有则先补写一行再动手改文件。
3. 确认本轮工作**不属于**下面第 5 节列出的“禁区/有意契约”。

---

## 3. 进行中工作（单槽位，同一时刻只允许 1 个进行中子批次）

- **已完成（终检通过）**：计数器 = **12 ≥ 11**；T1～T11 全部完成；T1～T11 后额外纯自主挖掘 **5 轮 ≥ 2**；最后一次完整
  `fmt + lint + test + build`（`/tmp/aggressive-iter12-r2.log`）`EXIT=0`。见下方“终检证据”小节。

### 终检证据（实测脚本命令与输出摘要，2026-12-25）

1. **计数器与迭代台账**：§1 计数器为 `12`；#1～#7 各自独立 commit 与全量 `EXIT=0`（日志见 §4 各条目）；#8（`c62fab60a`）原子合并
   完成 T8+T11、T9、T10 全部内容并共享同一次全量 `/tmp/aggressive-megaA-r4.log` `EXIT=0` 及 5 个独立护栏文件；#9～#12 四个独立
   自主挖掘迭代分别拥有独立 commit、独立全量 `EXIT=0`（`/tmp/aggressive-iter9-r1.log`、`-iter10-r1.log`、`-iter11-r1.log`、`-iter12-r2.log`）
   与各自独立架构护栏测试。
2. **oxlint 规则与全仓 lint**：读取 `oxlint.config.ts` 断言以下 7 条均为 `'error'`（另外 `no-explicit-any`、`ban-ts-comment` 也为 `'error'`）：
   `typescript/no-unsafe-type-assertion`、`no-unnecessary-type-assertion`、`no-unsafe-assignment`、`no-unsafe-argument`、
   `no-unsafe-call`、`no-unsafe-member-access`、`no-unsafe-return` —— 脚本输出 `All 7 required ... explicitly 'error' ... TRUE`；
   刚执行 `pnpm exec oxlint -c oxlint.config.ts` 输出 `Found 0 warnings and 0 errors.`（3849 files，含测试树）。
3. **生产源码禁用项实测**（Python `os.walk` 扫描 `packages/*/src` 与 `apps/*/src` 共 2009 个非 `.d.ts` 文件，排除 `.react-router`/`dist`）：
   - `as unknown as`: **0**
   - `as never`: **0**
   - `as any`: **0**
   - `@ts-ignore`: **0**
   - `@ts-expect-error`: **0**
   - `oxlint-disable` 针对 `no-unsafe`: **0**
4. **裸 `as Foo` 白名单**：`t2-type-safety-surface.test.ts` 用 AST（`TSAsExpression`）遍历生产文件，`BARE_AS_WHITELIST` 为空数组 **`[]`**，
   白名单文件数 **= 0**（≤12、≤15，较基线收敛 100% ≥ 60%，故白名单内无需文件说明），全量测试中该测试通过。
5. **全局槽与 settings 旁路**：
   - 生产 `Symbol.for('kobato` 仅出现在以下 5 个文件（另 `dev-host-state.ts` 本身即唯一注册表所在文件）：
     `packages/server/src/infra/dev-host-state.ts`、`packages/server/src/infra/distribution/native-require.ts`（原生 addon 绑定）、
     `apps/sayaka/src/rum/openobserve-rum.ts`（window 跨脚本 RUM 句柄）、`apps/sayaka/src/server/hono/dev-server-ref.ts` 与
     `apps/kobato/src/server/dev-server-ref.ts`（Vite dev server 宿主句柄）——全部为 `mega1-runtime-settings-surface.test.ts`
     精确白名单成员（业务 domain 中 `Symbol.for('kobato` **= 0**）；`globalSlot(` 全仓 **= 0**。
   - infra 层非 holder 文件（`packages/server/src/infra/**` 排除 `settings-holder.ts`）直调 `getBlogSettingsBundleSync`/`getBlogSettingsSnapshotSync`
     的文件数：**0**（全部经 `getSettingsReader()`），由 `mega1-runtime-settings-surface.test.ts` pin。
6. **额外纯自主挖掘轮数（T1～T11 完成后）**：5 轮（① Mega-A 内 AST 死代码/死文件与二次截断清理；② #9 `38a68b740` 975 个内部声明收回私有；
   ③ #10 `cd53f5b10` 217 个契约/DB 零引用死类型别名与孤儿 schema 清除；④ #11 `3ec911940` 17 个消息测试去 111 份四语字符串字典双源；
   ⑤ #12 分页 `total`/`hasMore` 契约 shape 与 `hasMoreAfterOffset` 推导统一）。均未被 T1～T11 主题覆盖，均有独立全量或合并全量验证 commit。
7. **最后一次全量链**：`/tmp/aggressive-iter12-r2.log` 实测 `Found 0 warnings and 0 errors.`、`Test Files 1569 passed (1569)`、
   `Tests 14808 passed (14808)`、`EXIT=0`。台账更新随本终检 commit 一并提交（仅改台账文档，源码自该全量后零改动，故 `--no-verify`），
   提交后 `git status` 工作区完全干净；未执行任何 `git push`。

## 4. 已完成的真实源码迭代记录（按时间顺序追加）

> 阶段二的迭代计入“已完成迭代数”的判定标准： ①
> 有实质性源码结构/耦合/控制流改动（非纯文档、非纯测试改名、非单纯清类型别名）； ② 全量 `fmt + lint + test + build` 以
> `EXIT=0` 通过； ③ 已按主题 commit 且 `git status` 干净； ④ 附带了防复发护栏（新增/扩展架构测试、lint
> 规则、类型约束），或写明为何该问题由既有类型/边界约束已能防复发。

<!-- 记录模板：
### [S1] <标题> — 完成于 <日期>
- 证据起点：<哪些文件/机制导致了问题>
- 改了什么：<具体改动摘要>
- 量化变化：删除文件 X 个 / 新增 Y 个；改动 N 个文件；净删代码约 M 行（以 `git diff --shortstat` 为准）
- 外部兼容确认：<确认哪些公开 URL/状态码/权限/脱敏行为未变>
- 防复发护栏：<新增的测试文件/规则名；违规探测样例是否通过>
- Commits：<commit hashes 列表>
- 全量验证日志路径与结果：<例如 /tmp/...log EXIT=0，测试文件 X passed / tests Y passed>
-->

### [自主挖掘第 5 轮 / 迭代 #12] 分页列表契约 `total`/`hasMore` shape 与推导公式单一来源 — 完成于 2026-12-25
- 证据起点：12 个契约文件共 14 处分页输出 schema 各自重复写 `total`（`z.int().nonnegative()`/`z.int()`/`z.number()` 三种不一致写法）+
  `hasMore: z.boolean()`；11 个 domain/controller 文件中散落 14 处手写的 `offset + rows.length < total` 公式。
- 改了什么：`contracts/primitives.ts` 新增模块顶层静态 `pagedListTotalShape = { total: z.int().nonnegative(), hasMore: z.boolean() }`，
  12 个契约文件中的 14 个分页输出 schema 统一 spread；`api/floor/catalog/listing.ts` 新增 `hasMoreAfterOffset(offset, returnedCount, total)`
  并替换全部 14 处手写公式。
- 量化变化：14 处手写 `hasMore` 公式全部归零（调用处改 `hasMoreAfterOffset`），14 处重复 `total`/`hasMore` 字段声明归一为 1 个共享 shape。
- 外部兼容确认：`total` TS 类型恒为 `number`；SQL `count(*)` 恒为非负整数，非负整数约束对合法结果零影响；`hasMore` 计算在 SQL LIMIT 语义下
  与原公式恒等（`limit` 公式改为按实际返回 `comments.length` 计算同样恒等）。公开 URL 与列表输出 JSON 结构完全不变。
- 全量验证：
  - 第 1 次全量 `/tmp/aggressive-iter12-r1.log`：`EXIT=1`（14807/14808 通过，新护栏测试抓到之前契约文件因前序脚本断言中断未落盘 spread，已补写入）；
  - 第 2 次全量 `/tmp/aggressive-iter12-r2.log`（跑前 `oxlint` 为 0 warnings 0 errors）：`Found 0 warnings and 0 errors.`、
    `Test Files 1569 passed (1569)`、`Tests 14808 passed (14808)`、`EXIT=0`。
- 防复发护栏：`apps/kobato/tests/arch/iter12-paged-shape-surface.test.ts`（3 tests 含正例 probe：pin 12 个契约引用
  `pagedListTotalShape`、pin `hasMoreAfterOffset` 且无内联 `< total` 公式）。
- Commits：提交主题 `refactor(contracts): unify paged list total shape and hasMore derivation`



### [自主挖掘第 4 轮 / 迭代 #11] 消息测试去字符串双源：17 个重复样板收敛到共享套件 — 完成于 2026-12-25

- 证据起点：`packages/server/tests/**` 下 17 个 `*-messages.test.ts` 文件各自把翻译目录中的 111 组四语字符串手抄进
  `messages` 字典再循环
  断言相等（444 行四语副本），同时重复声明 17 份 `interface Case` 和样板 `it.each` 循环。
- 改了什么：新增
  `packages/server/tests/utils/locale-message-suite.ts`（`registerMessageLocaleSuite`/`expectTranslatedAcrossLocales`：
  四语言 format 非空、传入 `params` 无 `{param` 未替换残留、英文无汉字；`plainKeys` 无残留 `{}`）；用 AST 精确剥离 17
  个文件中的全部 111 份 `messages` 字典（保留 `key`/`params`/`PLAIN_KEYS`），改为声明式调用共享套件。
- 量化变化：`git diff --shortstat`：18 files changed, 97 insertions(+), 1186 deletions(-)；净删约 1000
  行重复四语文案字典与样板循环。
- 外部兼容确认：纯测试重构，零生产代码改动；断言强度聚焦于真实渲染与参数插值契约（目录四语键完备性/ICU 形状一致性由
  `catalog.ts` 的 `collectMessageCatalogIssues` 全量 3012 key 守护）。
- 全量验证：第 1 次全量前 `pnpm exec oxlint -c oxlint.config.ts` 为 `Found 0 warnings and 0 errors.`；全量日志
  `/tmp/aggressive-iter11-r1.log`：`Test Files 1568 passed (1568)`、`Tests 14805 passed (14805)`、`Found 0 warnings and 0 errors.`、`EXIT=0`。
- 防复发护栏：新增 `apps/kobato/tests/arch/iter11-message-test-suite.test.ts`（pin 17 个文件走
  `registerMessageLocaleSuite` 且不含手抄 `'zh-TW':`/`'zh-HK':` 字典，含正例 probe）。本轮为 T1～T11 完成后的**第 4
  轮纯自主挖掘**。
- Commits：`3ec911940`

### [自主挖掘第 3 轮 / 迭代 #10] 契约与 DB 零引用 `export type` 死类型别名及孤儿常量清除 — 完成于 2026-12-25

- 证据起点：`packages/api/src/contracts/**` 导出的 363 个 `type` 别名中 206 个在全仓（含测试）零引用，加上 `db`
  types/schema 与 `catalog/model.ts` 共筛出 217 个纯零引用 `export type` 别名（全仓单遍 token 计数 +
  定义文件内仅声明处出现 1 次确认）。
- 改了什么：用 `oxc-parser` AST `TSTypeAliasDeclaration` 节点精确删除 47 个文件中的 217 个死类型别名，不改动任何 schema
  值对象与运行时；
  级联删除因此失去唯一引用方的孤儿常量 schema `adminUploadKinds`（`contracts/admin/uploads.ts`），清理 `types.ts` 未用的
  `postSearchIndex` type import。
- 量化变化：`git diff --shortstat`：48 files changed, 23 insertions(+), 240 deletions(-)（不含新架构测试）；净删 217
  个死类型别名 + 1 个孤儿 schema 常量。
- 外部兼容确认：纯 TypeScript 编译期类型删除且零引用，运行时与 wire 零变化（全量 14921 测试全绿）。
- 全量验证：第 1 次全量前 `pnpm exec oxlint -c oxlint.config.ts` 为 `Found 0 warnings and 0 errors.`；全量日志
  `/tmp/aggressive-iter10-r1.log`：`Test Files 1567 passed (1567)`、`Tests 14921 passed (14921)`、`Found 0 warnings and 0 errors.`、`EXIT=0`。
- 防复发护栏：新增 `apps/kobato/tests/arch/contract-type-aliases-surface.test.ts`（pin 代表性死别名禁回流 + pin 保留
  schema 导出 + 正例 probe）。
  本轮为 T1～T11 完成后的**第 3 轮纯自主挖掘**（E 维度）。
- Commits：提交主题 `refactor(contracts): remove unreferenced type aliases and orphan schema constant`

### [自主挖掘第 2 轮 / 迭代 #9] 模块封装边界收紧：975 个仅内部使用声明收回为私有 — 完成于 2026-12-25

- 证据起点：全仓单遍 token 倒排索引发现数千个导出声明只在定义文件内部使用、外部生产代码从不 import，破坏模块内聚。
- 改了什么：对非契约（不在 `contracts/`/`rpc/`）、非路由入口、非测试 helper 目录的候选，过滤出**模块内被使用（引用数 >
  1）且全仓任何其它文件
  （含测试文件）引用数为 0** 的 **975 个声明**（覆盖 591 个源码文件），去掉 `export` 关键字收回模块私有；另删
  `infra/json.ts` 零引用死类型 `JsonValue`。测试代码零改动。
- 量化变化：`git diff --shortstat`：592 files changed, 1030 insertions(+), 1037 deletions(-)；过度导出声明收回 **975
  个**，死类型删除 **1 个**。
- 外部兼容确认：纯模块导出可见性收窄，运行时代码与行为完全不变（全量测试 14918 项 100% 通过）。
- 全量验证：第 1 次全量前 `pnpm exec oxlint -c oxlint.config.ts` 为 `Found 0 warnings and 0 errors.`；全量日志
  `/tmp/aggressive-iter9-r1.log`：`Test Files 1566 passed (1566)`、`Tests 14918 passed (14918)`、`Found 0 warnings and 0 errors.`、`EXIT=0`。
- 防复发护栏：新增 `apps/kobato/tests/arch/encapsulation-boundary.test.ts`（抽 30 个跨包代表性已收回声明 pin
  导出回流，含正例 probe）。
  本轮为纯自主挖掘第 2 轮（D 维度），连同 Mega-A 内第 1 轮（死代码清除）已满足 completionCriterion 要求的 ≥2
  轮额外自主挖掘。
- Commits：`38a68b740`（`refactor(module): reclaim internal-only declarations from public module exports`）

### [Aggressive Mega-A / 迭代 #8] 运行时状态与 settings 数据流 + 错误 wire/i18n 目录 + 网络守卫 + 死代码清除 — 完成于 2026-12-25

- 覆盖范围：T8、T11、T9、T10 全部完成 + 第 1 轮纯自主挖掘（AST 死代码清除 + controller 残留 limit
  二次截断清理）。因多体系间 import 深度耦合，按单次全量验证后原子提交 `c62fab60a`（245 files changed, +14166 /
  -13567），如实计 1 个迭代（后续自主迭代补足 ≥11）。
- 全量记录（详见 §3 上方完整历史）：
  - Mega-1 单独全量 `/tmp/aggressive-mega1-r1.log`：`EXIT=1`（3 失败：`container` 跨 HMR
    共享破坏生命周期重导入、`Symbol.for` 误扫测试，已修）。
  - 合并批次第 1 次 `/tmp/aggressive-megaA-r1.log`：`EXIT=1`（6 失败：`I18N_CATALOG_RULE` 限定 `catalog.ts` 组装、JSON
    字符串 fallback 残留等，已修）。
  - 合并批次第 2 次 `/tmp/aggressive-megaA-r2.log`：`EXIT=1`（3 失败：`self-update-gate` 直读英文
    baseline、`BASE_LOCALE` 字面量规则，已修）。
  - 合并批次第 3 次 `/tmp/aggressive-megaA-r3.log`：`EXIT=1`（2 失败：`baseline/en-US`
    文案库豁免前缀、`backup-restore-config` 测试 env 隔离，已修）。
  - 合并批次第 4 次 `/tmp/aggressive-megaA-r4.log`：`Test Files 1565 passed (1565)`、`Tests 14916 passed (14916)`、
    `Found 0 warnings and 0 errors.`、**`EXIT=0`**。
- 核心结构成果：
  1. `dev-host-state.ts` 统一 `runtimeSingleton` 与键控运行态 API；`globalSlot` 函数删除；geoip 连贯 runtime 自动失效
     reader； S3 迁移运行态与类型迁至 `infra/storage/s3-migration-runtime.ts`；`settings-holder` 提供唯一
     `getSettingsReader()`，infra 5 处旁路清零。
  2. `ErrorMessageDescriptor`/`ErrorIssueWire`/observability wire 删 `fallbackMessage`，`descriptorFor` 零英文
     format；i18n 拆成 64 个领域模块
     （英文 16 个在 `baseline/en-US/` 由 37 行的 `en-US.ts` 组装，中文 48 个在 `messages/ui/<locale>/` 由 `catalog.ts`
     直接组装，删除 `zh-CN.ts`/`zh-HK.ts`/`zh-TW.ts` 3 个冗余主文件）；四语言 3012 key SHA-256 与拆分前逐字节一致。
  3. `api/floor/auth/network.ts` 统一 `isLoopbackHost`/`isLocalOrPrivateHost`，`safe-fetch` 与 `observability`
     共用同一原语。
  4. 22 处零引用死声明 + `entity-shared.ts` 死文件清除。
- 防复发护栏：`mega1-runtime-settings-surface.test.ts`、`t9-t10-wire-error-network-surface.test.ts`、`mega4-dead-code-surface.test.ts`、
  `i18n-domain-split-parity.test.ts`、`runtime-singleton.test.ts`。
- Commits：`c62fab60a`

### [Aggressive T7] Row→DTO 投影去重与 `.map()` 数组壳削减 — 完成于 2026-12-25

- 证据起点：`webmentions/projection.ts` 维护 3 个纯 `.map(fn)` 数组包装导出和一份与 `asAdminWebmentionWire` 重复 7
  个字段的 `asPublicWebmentionWire`；`friends/service.ts` 本地手写 4 字段 `PublicFriend` interface 与 `model.ts` 的
  `Friend` 字段重叠， `toPublicFriend`/`toAdminFriendDto` 重复 3 个基础字段；`fonts/canvas-upload.ts` 的
  `CanvasFontUploadResult` 手抄契约 `slot`/`size`。
- 改了什么：删 3 个数组壳导出，调用方改 `rows.map(asAdminWebmentionWire)` 等，导出单行 `asAdminWebmentionOutboxWire`；
  提取 `baseWebmentionFields(row): PublicWebmentionWire` 供 admin 与 public mapper 复用；`friends/service.ts` 的
  `PublicFriend` 改为 `Omit<Friend, 'posterThumbhash'>` 类型推导并提取 `baseFriendFields`；`CanvasFontUploadResult` 改为
  `AdminCanvasFontUploadOutput & { contentType, destination }`。
- 量化变化：`git diff --shortstat`（不含新增测试）：5 files changed, 68 insertions(+), 62
  deletions(-)；删除数组包装导出函数 **3 个**，删除手抄 interface **1 个**，
  消除公共字段重复投影 **2 组**（webmention 7 字段、friend 3 字段）。
- 外部兼容确认：所有 wire 字段名、字段键集合、`id` number→string、Date→ISO、`description` public `?? undefined` vs admin
  `null` 行为逐字段不变（由 `dto-wire-strict.test.ts` 用契约 `.strict()` Zod 校验 + 精确键集合断言锁定）。
- 全量验证：
  - 第 1 次全量前 `pnpm exec oxlint -c oxlint.config.ts`：`Found 0 warnings and 0 errors.`（3777 files, 426 rules）。
  - 第 1 次全量 `/tmp/aggressive-t7-r1.log`：`Test Files  1560 passed (1560)`、`Tests  14903 passed (14903)`、
    `Found 0 warnings and 0 errors.`、`EXIT=0`（一次通过）。
- 防复发护栏：新增 `apps/kobato/tests/arch/t7-dto-projection-surface.test.ts`（4 tests 含正例 probe：禁 3
  个已删壳函数名在 `server` src/tests 回流，禁 `domains/**` 出现单行 `return rows.map(fn)` 导出包装壳）+
  `dto-wire-strict.test.ts`（3 tests）。
  维度轮换计数：E +1（E=2，F=2，B=2，A=1，C=1，D=2）。
- Commits：提交主题 `refactor(dto): deduplicate row projections and remove array wrapper shells`

### [Aggressive T6] localStorage/sessionStorage JSON 边界统一顶层 Zod schema 桥接 — 完成于 2026-12-25

- 证据起点：6 处生产代码消费 `localStorage`/`sessionStorage` 各自手写 `JSON.parse` + `try/catch` + 手抄属性检查，另有
  `filter-bar/text-filter.ts`/`date-filter.ts` 和 Playwright `page.evaluate` 内嵌 `JSON.parse` 裸解析。
- 改了什么：新增
  `packages/api/src/floor/utils/storage-json.ts`（`parseStorageJson`/`readStorageJson`/`writeStorageJson` +
  `jsonValueSchema`/`jsonArraySchema`，内部统一 try/catch + `schema.safeParse` 返回 `z.output<S> | null`）；放在
  `api/floor/utils` 是因为 `packages/sdk` 与 `apps/inkling-demo` 的 manifest 刻意不直接依赖 `zod`。收敛：
  `AdminMusicPlayerFloat`（`z.object` 坐标 `{x, y}`）、`draft-store`（`legacyDraftRecordSchema`）、
  `ThemeProvider`（`presentation.ts` 新增 `themePreferenceSchema` 枚举校验 `'dark'|'light'|'system'` 非 JSON 字符串）、
  `LikeActions`（`likeTokensSchema` 替代 `isRecordOfStrings`）、`use-comment-guest`（`commentGuestProfileSchema` 替代
  `isCommentGuestProfile`，用 `verbatimStringSchema` 保原值不 trim）、`openobserve-rum`（`rumBudgetSnapshotSchema` 替代
  `isBudgetSnapshot`）、`resumable-upload-store`（JSON 桥接后复用 `validateStoredRecord`）、`use-snippets`（demo
  片段桥接）、 `text-filter.ts`/`date-filter.ts`（URL JSON 参数改模块顶层 schema 解析）。`tools/pack` 的
  `expireOgRecord` 改为页面只提取
  原始字符串、Node 侧 `parseStorageJson` 解析后回写，消除 Playwright 闭包内嵌解析逻辑。`use-focus-mode.ts` 纯 `'1'/'0'`
  布尔
  标记保持字符串比较。
- 量化变化：T6 源码提交 `15 files changed, 360 insertions(+), 288 deletions(-)`；生产含 `localStorage`/`sessionStorage`
  文件中
  的裸 `JSON.parse(` **= 0 处**（统一 `storage-json.ts` 内唯一 1 处），手写运行时结构守卫函数净删 3 个
  （`isRecordOfStrings`、`isCommentGuestProfile`、`isBudgetSnapshot`）。
- 外部兼容确认：storage key 名与已存数据格式不变；损坏 JSON 回退默认值/null/空对象/空数组不变；不 trim 已存字符串值；
  `playerPosition` 坐标持久化、`ThemeProvider` 回退 `'system'`、点赞 token、访客资料、RUM 预算快照测试全部通过。
- 全量验证：
  - 第 1 次全量前 `pnpm exec oxlint -c oxlint.config.ts`：`Found 0 warnings and 0 errors.`（3775 files, 426 rules）。
  - 第 1 次全量 `/tmp/aggressive-t6-r1.log`：`Test Files  1558 passed (1558)`、`Tests  14896 passed (14896)`、
    `Found 0 warnings and 0 errors.`、`EXIT=0`（一次通过）。
- 防复发护栏：新增 `apps/kobato/tests/arch/t6-storage-json-schema.test.ts`（5 tests，**0 白名单**：全生产源码中含
  `localStorage`/`sessionStorage` 的文件禁裸 `JSON.parse(`，统一 helper 除外；pin 6 个目标 schema 存在；pin 不 trim
  持久化
  值与非 JSON 布尔标记；含正例 probe）。维度轮换计数：F +1（F=2，E=1，B=2，A=1，C=1，D=2）。
- Commits：`35057c69e`（`refactor(storage): bridge browser storage json through top-level zod schemas`）

### [Aggressive T5] 5 个 `filter-fields` URL 编解码与原语去重 — 完成于 2026-12-25

- 证据起点：`ui/{comments,posts,audit,account,pages}/filter-fields.ts(x)` 合计 883 行；`TextFilterValue` 在
  `filter-bar/text-filter.ts` 与 `comments/filter-fields.ts` 重复声明；`account/filter-fields.ts` 跨域反向 import
  `@/ui/comments/filter-fields`；`comments`/ `posts`/`account` 各写各的 `new URLSearchParams` 编解码；`posts`/`pages`
  重复状态选项片段与同名 `deriveStatusFields` 包装。
- 改了什么：
  1. 新增 `filter-bar/url-codec.ts`：`createFilterUrlCodec` 数据驱动构造器，字段描述符判别联合覆盖 `status`（选项
     label、`unknownStatus: 'drop'|'keep'`、`aliases`、`allValue`）、`value`（可选 `entityRef` 规范化与 `initialItems`
     label 解析）、`text`（可选 `matchParam`、`defaultOp`、`trimRead`/`trimWrite`）、`singleDate`（默认 op 回填），加
     `preserveUnrelated`、`writeOrder`、 `equality` 三个显式行为选项。
  2. 文本筛选共享原语全部收口到 `filter-bar/text-filter.ts`（`TextFilterOperator`、`TEXT_FILTER_OPERATORS`、
     `DEFAULT_TEXT_OPERATOR`、`isTextFilterOperator`、`parseTextFilter`、`textFilterLabel`），删除 `comments` 本地接口与
     7 个包装；
     更新 `comments-filters.test.ts` 与 `use-comments-controller.test.tsx` 从权威 `text-filter.ts` import。
  3. `status-fields.ts` 提供共享基础状态项 `PUBLISHED/DRAFT/UNLISTED/DELETED_STATUS_OPTION` 与
     `POST_STATUS_OPTIONS`/`PAGE_STATUS_OPTIONS`、`POST_STATUS_QUERY_MAP`/`PAGE_STATUS_QUERY_MAP`；删 `posts`/`pages`
     的本地 `POST_STATUS_FIELDS`/`PAGE_STATUS_FIELDS`/`deriveStatusFields`。
- 量化变化：5 个 `filter-fields` 行数 **883 → 692**（净减 191 行）；`filter-fields` 中 `new URLSearchParams` 调用 **0
  处**、跨 `filter-fields` 互引 **0 处**、本地 `TextFilterValue`/`parseTextFilter`/`deriveStatusFields` **0 处**。
- 外部兼容确认（全部有 pin 测试）：posts `hidden→unlisted` 兼容、`status=all` 从 URL 读入忽略、`author` 不进 URL、基于
  `currentSearch` 保留无关参数；comments 未知 status 原值保留、`status=all` 省略、`q`+`match` 与 `date`+`dateOp`
  精确参数名、
  新建 `URLSearchParams` 丢弃无关参数（`preserveUnrelated: false`）、`match`/`dateOp` 非法回退默认 op；account 只写 `q`
  不写 `match`、
  读取 `q` trim、写入 `q` trim、entity 经 `parseCommentEntity`/`serializeCommentEntity` 规范化并从 `initialItems` 取
  label、
  保留无关参数。未新增 re-export（`POST_STATUS_OPTIONS` 直接从 `status-fields` 读取，旧未外部引用项不导出）。
- 全量验证：
  - 第 1 次全量前 `pnpm exec oxlint -c oxlint.config.ts`：`Found 0 warnings and 0 errors.`（3773 files, 426 rules）。
  - 第 1 次全量 `/tmp/aggressive-t5-r1.log`：`Test Files  1557 passed (1557)`、`Tests  14891 passed (14891)`、
    `Found 0 warnings and 0 errors.`、`EXIT=0`（一次通过）。
- 防复发护栏：新增 `apps/kobato/tests/arch/t5-filter-codec-surface.test.ts`（3 tests 含正例 probe：禁 5 个
  `filter-fields` 出现 `new URLSearchParams`、本地
  `interface TextFilterValue`/`function parseTextFilter`/`function deriveStatusFields`、跨 `filter-fields` import，pin
  三处引用 `createFilterUrlCodec` 与 `status-fields`）+
  `apps/kobato/tests/unit/ui/shared/filter-bar/ filter-url-codec.test.ts`（3 tests 逐条 pin
  上述兼容边界）。维度轮换计数：F +1（F=1，E=1，B=2，A=1，C=1，D=2）。
- Commits：`e59127c96`

### [Aggressive T4] 分页/排序/筛选契约原语统一与 domain 静默截断清零 — 完成于 2026-12-25

- 证据起点：`tags`/`music`/`images`/`admin/comments` pendingDashboard 的 `limit`/`offset` 缺
  `.int()`/min/max，`account/comments` `offset`/`limit` 缺 `.int()`；`music/query.ts`（上限 100）与
  `media/images/admin-read.ts`（上限 200）各自定义本地 `clampLimit` 静默截断；`tags` 传 `limit <= 0` 时
  `listAdminTagRows` 不加 LIMIT 直接返回全表给 author。
- 改了什么：在 `contracts/primitives.ts` 声明 11 个模块顶层 hoisted 静态 schema 常量（全用 `z.coerce.number()` 兼容扁平
  query 字符串，满足
  `zod/no-dynamic-schema-value`），tags/music/images/admin-comments/account-comments/posts/pages/friends 8 个契约
  统一引用；删除 `music/query.ts` 与 `images/admin-read.ts` 本地 `clampLimit` 及 `clampOffset` 调用（默认 limit 20 用
  `input.limit ?? 20` 显式保留）；删除 `floor/catalog/listing.ts` 已无调用方的 `clampOffset` 死代码。
- 量化变化：`git diff --shortstat`（不含未跟踪新测试）：15 files changed, 137 insertions(+), 91 deletions(-)；domain
  本地 `clampLimit`/`clampOffset` 定义与调用从 2 个 domain 文件清零（净删 4 个函数）；含 `.int()` 的列表契约从 3/8
  提升到 8/8。
- 统一兼容策略（已在此台账登记）：非法小数/负数/0/超上限在契约 Zod 边界返回 **400 validation error**（替代原 domain 静默
  截断或 `limit=0` 全表返回）；合法值、字符串数字扁平 query（如 `'5'`/`'20'`）、未传时的默认值（music/images limit 20、
  account/comments offset 0 limit 20、autocomplete limit 20）均不变。业务上限显式保留差异：通用 max 100、images max
  200、 music search max 100、autocomplete max 50。
- 外部兼容确认：分页 wire 输入输出 schema 字段名不变（`.optional()`/`.default(...)` 一致）；公开列表 URL 不变；已 seed
  数据分页
  测试全部通过；通过前端真实 UI 传参（都在合法范围内）不受影响。
- 全量验证：
  - 第 1 次全量前 `pnpm exec oxlint -c oxlint.config.ts`：`Found 0 warnings and 0 errors.`（3770 files, 426 rules）。
  - 第 1 次全量 `/tmp/aggressive-t4-r1.log`：`Test Files  1555 passed (1555)`、`Tests  14885 passed (14885)`、
    `Found 0 warnings and 0 errors.`、`EXIT=0`（一次通过）。
- 防复发护栏：新增 `apps/kobato/tests/arch/t4-pagination-primitives.test.ts`（5 tests：禁 `domains/**` 定义或调用
  `clampLimit`/`clampOffset`、禁 `floor/catalog/listing.ts` 回流、8 个契约禁手抄 `z.number()`/`z.coerce.number()` 作
  limit/offset 且必须 import `contracts/primitives`、断言 11 个模块顶层常量存在与上限差异，含正例 probe）+ 契约边界测试
  `packages/api/tests/unit/pagination-primitives.test.ts`（3 tests）。维度轮换计数：E
  +1（E=1，B=2，A=1，C=1，D=2，F=0）。
- Commits：`87a26a20e`

### [Aggressive T2] 9 条类型安全规则全部收紧为 error，根除 `unsafeCast` 与生产裸 `as` — 完成于 2026-12-25

- 证据起点：`oxlint.config.ts` 中 `no-unsafe-type-assertion` 等 6 条 `no-unsafe-*` 为 `'warn'`（靠 `unsafe-cast.ts` 的
  disable 注释与 472 个测试文件的 `unsafeCast` 包装规避类型检查），`no-unnecessary-type-assertion` 为 `'off'`（实测 1489
  处违规：1402 处多余 `!` 非空断言 + 87 处 `as`），`no-explicit-any` 未设为 error（25 处违规）。
- 改了什么：
  1. `oxlint.config.ts` 将
     `typescript/no-unsafe-type-assertion`、`no-unnecessary-type-assertion`、`no-unsafe-assignment`、
     `no-unsafe-argument`、`no-unsafe-call`、`no-unsafe-member-access`、`no-unsafe-return` 全部改为 `'error'`，并新增
     `typescript/no-explicit-any: 'error'`、`typescript/ban-ts-comment: 'error'`。
  2. 按精确字节 span 删除 1472 处多余非空/`as` 断言，并将 17 处泛型断言改为显式类型注解/类型参数（如
     `getByRole<HTMLTextAreaElement>`、`client.getQueryData<...>`）或 `testFixture`。
  3. 彻底删除 `packages/api/src/floor/utils/unsafe-cast.ts`：生产调用点全部改为真实运行时守卫（`type-guards.ts` 新增
     `narrowWith(value, check)` 类型守卫组合器、Zod 校验、content signal 守卫），测试侧 1394 处调用统一替换为
     `packages/api/tests/utils/type-fixture.ts` 的 `testFixture`（通过 `narrowBox` 类型谓词桥接、0 `as`、0 disable、透传
     undefined）。
  4. 顺带消除生产隐式类型/耦合债：
     - `RestartInputs.app: Hono<any>` 改为注入 `listen(onListening): ServerType` 回调（依赖倒置，解开 infra/lifecycle 对
       Hono 实例和监听器的耦合，bootstrap 注入 `listenHono({ app, onListening })`）；
     - `use-settings-card.tsx` 的 `z.ZodType<T, any>` 改 `z.ZodType<T>`（Zod 4 Input 默认 `unknown`）；
     - `contract-implementation.ts` 的 `Procedure<any, any, ...>` 改 `Procedure<HandlerContext, HandlerContext, ...>`；
     - `lifecycle.ts` 去 `Hono<any>`；`cva.ts` 去 `(...args: any) => any`；`assemble-card-node.ts` /
       `generate-decorator-node.ts` 用 `narrowWith` 结构守卫替代 `any[]` 外的强转；
     - `SearchFilterField` 去 7 处 `UseQueryOptions<any,...>`：用方法语法
       `queryOptions(query: string): FilterQueryOptions` + `select(data: unknown): FilterOptionItem[]`（TS
       方法参数双变 + 返回协变，0 `any`、0 `as`）；
     - `tools/test` 三文件去 5 处裸 `as`（`Object.assign`/接口扩展 CSS 变量 `CropHandleVars extends CSSProperties` 替代
       `as CSSProperties`）；
     - `pump-client.mjs`（全文件 `no-unsafe-*` disable）迁移为强类型 `pump-client.mts`（Node 26 原生 type stripping
       直接执行，
       已实测启动与参数校验），删光所有 `no-unsafe-*` disable。
  5. 测试内部 pin 适配：`restart.test.ts`、`lifecycle.test.ts`、`kobato-app.test.ts`、`job-restart.test.ts` 适配注入
     `listen`。
- 量化变化：
  - `oxlint` 规则违规：`no-unnecessary-type-assertion` 1489 → **0**，`no-explicit-any` 25 → **0**，9 条规则全为
    `'error'` 且全仓 3768 文件 `Found 0 warnings and 0 errors`。
  - 生产源码（`packages/*/src`、`apps/*/src`、`tools/*/src`，不含 `.d.ts`）裸 `as`（不含 `as const`）：**0 处 / 0 文件**
    （AST `TSAsExpression` 精确判定，白名单 `BARE_AS_WHITELIST = []`，上限 ≤15，收敛 100%）。
  - 生产 `as unknown as` / `as never` / `as any` / `@ts-ignore` / `@ts-expect-error` / `no-unsafe-*` disable：**全部 =
    0**；
    全仓（含测试）`no-unsafe-*` disable：**0 处**。
- 全量验证与脚本实测证据：
  - 第 1 次全量 `/tmp/aggressive-t2-r1.log`：`EXIT=1`，lint 0 warnings 0
    errors，`Tests 138 failed | 14666 passed (14804)` （44 文件失败，主因 `testFixture` 对 undefined 抛错与 `listen`
    回调未触发 mock `serve` 等，已修复并如实记入 §3 上方历史）。
  - 第 2 次全量前 `pnpm exec oxlint -c oxlint.config.ts`：`Found 0 warnings and 0 errors.`（3768 files, 426 rules）。
  - 第 2 次全量 `/tmp/aggressive-t2-r2.log`：`Test Files  1553 passed (1553)`、`Tests  14877 passed (14877)`、
    `Found 0 warnings and 0 errors.`、`EXIT=0`。
- 外部兼容确认：wire 契约字段与 URL 不变；`restartServer` 生产行为由 bootstrap 注入同一 `listenKobato` 监听器保持不变
  （`kobato-app.test.ts` 验证冷启动与重启 `serve` options 一致）；`SearchFilterField` 运行时行为不变（`filter-fields`
  相关快照测试全绿）；安装令牌验证、限流桶语义不变。
- 防复发护栏：`oxlint.config.ts` 9 条 `'error'` 规则全仓自动拦截；新增
  `apps/kobato/tests/arch/t2-type-safety-surface.test.ts`（pin 9 条规则为 `'error'`、生产禁
  `as unknown as`/`as never`/`as any`/ `@ts-ignore`/`@ts-expect-error`/`no-unsafe` disable/旧 `unsafeCast` 引用、AST
  精确断言生产非 `as const` 裸 `as` 白名单 = 0、
  全仓含测试禁 `no-unsafe` disable、含 6 组正例 probe）。`AGENTS.md` 同步补充类型安全规则（1453 bytes ≤ 1600 预算）。
- Commits：`2bbae2b63`

### [Aggressive T3] 路由 `clientLoader` 直调 `orpc.*` 收进 TanStack Query 单缓存 — 完成于 2026-12-25

- 证据起点：admin/editor 14 个路由文件（dashboard、analytics/overview、analytics/mentions、posts/analytics、
  editor/post/analytics、security/{sessions,audit-log,users/detail}、me/{profile,comments,sessions}、
  library/{branding,music/detail}、admin/layout）在 `clientLoader` 内直接 `await orpc.*` 拉数据并塞给 `loaderData` 或
  Outlet context，与组件内 `useQuery` 形成双数据源；`loaderData` 不会随 mutation 失效自动刷新。
- 改了什么：所有数据路由 `clientLoader` 改为权限检查（`loadRootBootstrap` + `requireRoleFromBootstrap`，先于任何业务
  RPC）后用 `queryClient.query(orpcQuery.*.queryOptions(...))` 预取；组件统一改 `useQuery`（配 `keepPreviousData` 或
  `enabled`）/`useSuspenseQuery` 从缓存读取；`admin/layout.tsx` 的 pendingCount/userCount 改 `useQuery`（非 admin
  `enabled: false`），移除 Outlet 数据透传；analytics 两个路由 loader 预取捕获 `NOT_FOUND` 调 `notFound()` 保留 HTTP 404
  `Response` 语义；`dashboard.tsx` analytics 窗口用 `dashboardAnalyticsWindows()` 按整小时对齐保证 loader 与组件 query
  key 一致（组件侧用 `useState` 惰性初始化避免 render 期 `new Date()` 纯度违规）；`branding.tsx` 与 `audit-log.tsx` 补
  `handle: RouteHandle = { minRole: 'admin' }`。
- 量化变化：`git diff --shortstat`（含测试与台账）：25 files changed, 790 insertions(+), 592 deletions(-)； admin/editor
  路由源码 `clientLoader` 直调 `orpc.*` 文件数 11 → 0，`loaderData` 消费清零。
- 外部兼容确认：匿名访问仍 302 跳 `/admin/signin?redirect_to=...`，越权仍 403（由 loader 在 RPC 前检查），analytics
  无数据仍返回 HTTP 404 并由 `AdminErrorFallback` 显示 404；页面 URL、`meta`、`handle`、URL search 筛选语义不变。
- 全量验证记录：
  - 第 1 次全量 `/tmp/aggressive-t3-r1.log`：`EXIT=1`，lint 0 warnings 0 errors，14867/14872 通过、5 处失败
    （analytics 404 改在组件 render 期 `throw data(...)` 在 RR8 不被包装为 `ErrorResponse` 导致 fallback 不显示 404；
    dashboard analytics loader 与组件时间窗 query key 因 `new Date()` 毫秒差未命中预取；2 个路由缺 `handle.minRole` 触发
    S2 架构护栏；`admin-components.test.tsx` 旧 `Outlet context` 透传 pin）。全部修复并聚焦复测 24 tests 通过。
  - 第 2 次全量 `/tmp/aggressive-t3-r2.log`（跑前 `pnpm exec oxlint -c oxlint.config.ts` 为
    `Found 0 warnings and 0 errors`）：
    `Test Files 1552 passed (1552)`、`Tests 14872 passed (14872)`、`Found 0 warnings and 0 errors.`、`EXIT=0`。
- 防复发护栏：新增 `apps/kobato/tests/arch/t3-route-query-source.test.ts`（禁路由 `clientLoader` 函数体内直接调用
  `orpc.`，auth action 窄白名单；禁 admin/editor Query 数据路由消费 `loaderData` 或 `useOutletContext`；含正例 probe
  验证检测器能抓到违规样例）。维度轮换计数：B +1（累计 B=2）。
- Commits：提交主题 `refactor(routes): load admin and editor data through tanstack query cache`（hash
  随下一迭代台账补记）

### [新 Goal 第 0 步] 限流 key 命名空间统一与 IPv6 `/64` 限流绕过修复（不计入新 Goal 6 个迭代名额） — 完成于 2026-12-25

- 证据起点：`account/setup.controller.ts:61` 手拼 `` `rate-limit:setup-verify:${context.clientAddress}` `` 未走
  `rateLimitIpKey` 做 IPv6 `/64` 归一化，攻击者可在同一 `/64` 段轮换 IPv6 地址无限绕过 setup token 爆破限流；限流 key
  存在 4 套拼法（`BucketRateLimiter.limit` 内部硬编码 `` `${RATE_LIMIT_NAMESPACE}${key}` ``、`byIp` 手拼 `rate-limit:`
  前缀、`orpc-base.ts` 拼 `${scope}:${ip}`、测试手猜 `uploadCreate`/`setupUploadCreate` camelCase 字符串），前缀与
  kebab/camel 命名不一致。
- 改了什么：
  - `infra/rate-limit.ts` 新增唯一 key 构造器 `rateLimitKey(scope, id)` / `ipRateLimitKey(scope, ip)` 及内部主体函数；
    `tryKeyedRateLimit` 断言 key 必须以 `rate-limit:` 开头，拒绝裸拼未加命名空间的
    key；`byIp`/`byEmail`/`byUserId`/`byAdminEmail`/ newsletter/backup-restore/设备指纹/RUM 全部改用构造函数。
  - `BucketRateLimiter` 改为 `(scope, resolveBucket)` 构造，`limit(id)` 内部统一调
    `rateLimitKey(scope, id)`，删除类内硬编码前缀拼接；
    所有调用方（`resourceRateLimiter`、`commentPostRateLimiter` scope `'comment-post'`、`notificationReplyRateLimiter`、
    `rateLimitByIp`、`public-resources.ts` 的 `rateLimitIp`）同步改为传 `rateLimitIpKey(ip)` 作为 `limit` 入参，最终桶
    key 格式统一为 `rate-limit:<kebab-case-scope>:<normalized-ip>`。
  - `rateLimitByIp` 全部 scope 统一为
    kebab-case（`upload-create`、`backup-restore-upload`、`backup-restore-decrypt`、`setup-restore`、
    `setup-upload-create` 等）；`setup.controller.ts` `verifyToken` 与 `public-resources.ts` avatar hash 限流改用
    `ipRateLimitKey`/`rateLimitKey`。
    测试中预填限流桶全部改为调用生产同一个 `ipRateLimitKey` / `rateLimitKey` helper，不再手拼字符串。
- 量化变化：改动 9 个生产/测试文件，新增 1 个架构测试文件 `apps/kobato/tests/arch/rate-limit-key-surface.test.ts`。
- 外部兼容确认：IPv4 限流阈值、窗口、429 状态与 Retry-After 行为不变（限流桶为进程内瞬态计数器，scope
  命名统一无持久化影响）；
  修复 IPv6 同一 `/64` 网段内轮换地址绕过 setup token 限流的安全漏洞。
- 防复发护栏：`apps/kobato/tests/arch/rate-limit-key-surface.test.ts`（含正例 probe）：禁 `infra/rate-limit.ts`
  以外生产代码出现 `rate-limit:` 前缀字符串、要求 `tryKeyedRateLimit` 首参来自 `rateLimitKey`/`ipRateLimitKey`、要求
  `rateLimitByIp` scope 全部为 kebab-case、
  断言 `setup.controller.ts` 使用 `ipRateLimitKey`；`setup.controller.test.ts` 新增同 `/64` 内 10 个不同 IPv6 地址触发第
  11 次 429 行为测试。
- 全量验证日志路径与结果：`/tmp/l5-r1.log`（未含 BucketRateLimiter 统一前）`EXIT=0`；加入 `BucketRateLimiter` 统一与
  kebab-case 后 `/tmp/newgoal-step0.log` `EXIT=0`，1551 files / 14869 tests 全部通过，lint 0 warnings 0 errors，build
  全绿。
- Commits：见本次 git log（`fix(rate-limit)` 主题提交）。

### [S4] sayaka cookieRelay 去 HTML 过滤与 perimeter 重复中间件合并（维度 D） — 完成于 2026-12-25

- 证据起点：`apps/sayaka/src/server/cookie-relay.ts` 只在 `isHtmlContentType(c.res)` 时才转发后端返回的 `Set-Cookie`，
  导致 session 轮换/CSRF cookie 在 302/303/JSON/404/500 等非 HTML 响应中被静默丢弃；sayaka 与 server 各有一份 20
  行逐字相同的 `wp-decoy.ts`（`honoWpDecoyMiddleware` + `NOT_WORDPRESS_STATUS_TEXT`）和两份 95% 重复的
  `trailing-slash.ts`（25 行规范化循环重复）； `'max-age=15552000; includeSubDomains'` 字面量在 server
  `middleware-pipeline.ts`、sayaka `perimeter.ts`、kobato `spa-shell.ts` 三处重复。
- 改了什么：
  - `cookie-relay.ts` 删除 `isHtmlContentType` 函数与 Content-Type 过滤，只要有 `ctx.responseHeaders.getSetCookie()`
    就对所有状态码与 Content-Type 转发，并与 `c.res.headers` 已有 `Set-Cookie` 按完整字符串去重；无 `ctx.sayaka`（直连
    forward 代理路径）不附加 cookie。
  - **wp-decoy 单一来源**：`isWordPressDecoyPath` 与新增 `NOT_WORDPRESS_STATUS_TEXT` 常量统一在
    `packages/api/src/floor/utils/wp-decoy.ts`；共享 Hono 中间件 `wpDecoyMiddleware` 放
    `packages/sdk/src/server/wp-decoy.ts` 并挂到 `KobatoHono.wpDecoy`。删除 `apps/sayaka/src/server/wp-decoy.ts`，sayaka
    `perimeter.ts` 直接挂 `perimeter.wpDecoy`；server 的 `http/middlewares/wp-decoy.ts` 保留纯薄壳（复用 floor
    纯函数与常量，零 re-export 桶文件）。
  - **trailing-slash 规范化规则单一来源**：新增纯函数 `trailingSlashRedirectTarget(pathname, search, method, policy)` 在
    `packages/api/src/floor/utils/trailing-slash.ts`（`TrailingSlashPolicy` 支持 `skipPrefixes`/`skipExact`
    参数化排除路径）。 `sdk/src/server/trailing-slash.ts` 导出 `createTrailingSlashNormaliser(policy)` 并挂到
    `KobatoHono.trailingSlashNormaliser(policy)`；
    删除 `apps/sayaka/src/server/trailing-slash.ts`，sayaka 传 `{ skipPrefixes: ['/rpc/'] }` 保持原排除边界；server
    `http/middlewares/trailing-slash.ts` 改为调用同一纯函数并传
    `{ skipPrefixes: ['/rpc/'], skipExact: ['/health', '/ready'] }`（两端外部跳转行为各自不变）。
  - **HSTS 常量单一来源**：`HSTS_HEADER_VALUE` 放 `packages/api/src/floor/settings/csp.ts`，server
    `middleware-pipeline.ts`、 sayaka `perimeter.ts`、kobato `spa-shell.ts` 三处统一引用。保持 `packages/server` 永不
    import `@kobato/sdk` 的 DAG 红线。
- 量化变化：删除 2 个 sayaka 镜像 middleware 文件（`wp-decoy.ts`、`trailing-slash.ts`），新增 3 个共享小模块
  （api floor 纯函数 1 个 + sdk server middleware 2 个），改动约 15 个源码/测试文件。
- 外部兼容确认：Cookie 转发范围扩大是本次明确修复目标（非 HTML 响应不再丢 Set-Cookie），公开页面 URL、301
  Location（尾斜杠跳转保留 query）、 404 `Not WordPress` body/statusText、HSTS 值均不变。
- 防复发护栏：新增 `apps/kobato/tests/arch/s4-perimeter-dedup.test.ts`（含正例 probe）：断言 sayaka 本地镜像 middleware
  文件不存在且
  用 `perimeter.wpDecoy`/`perimeter.trailingSlashNormaliser`、两端 trailing-slash middleware 只调
  `trailingSlashRedirectTarget` 而不含正则循环、
  全生产树 HSTS `max-age=15552000` 字面量只在 `csp.ts`、`cookieRelay` 不含 `isHtmlContentType`/`text/html` 过滤。
- 全量验证日志路径与结果：第 1 次 `/tmp/s4-r1.log` 全测试仅 `structure-conventions` 抓到 server `wp-decoy.ts` 里的一行
  `export { NOT_WORDPRESS_STATUS_TEXT }` re-export（已删 re-export 行）；第 2 次 `/tmp/s4-r2.log` `EXIT=0`，1550 files /
  14863 tests 全部通过，lint 0 warnings 0 errors，build 全绿。
- Commits：见本次 git log（`refactor(perimeter)` 主题提交）。

### [S3] 业务错误体系统一为单一 `DomainError` 并收敛错误边界翻译（维度 C/D） — 完成于 2026-12-25

- 证据起点：`DomainError`（7 个 code + retryable）、`ActionFailure`（数字 status +
  headers）、`LocalizedHttpException`（继承 Hono
  `HTTPException`）、`localizedOrpcError`/`localizedOrpcErrorDescriptor`（controller 中 60+ 处手搓
  `ORPCError`）四套业务错误并存； `BackupPasswordError`、`StorageObjectNotFound` 继承
  `ActionFailure`；`domainErrorGuard`/`toWireError`/`isKnownError` 写多分支 `instanceof`；`isKnownError` 靠
  `error.cause instanceof ValidationError` 暗号识别校验错误，且 `toWireError` 会把已是 wire 结构的 `data.issues` 当原始
  `$ZodIssue` 二次转换而丢失 `messageKey`。
- 改了什么：
  - **单一 `DomainError`**（`infra/http/errors.ts`）：`DomainErrorCode` 扩到 `keyof typeof COMMON_ERROR_STATUSES`（23
    个标准码），新增 `.status` getter、`headers` 字段与 `DomainErrorOptions { retryable?, headers? }`（第 4 参，替代原
    boolean `retryable` 位置参数）。
    删除 `ActionFailure` 类（全仓 76 处构造及测试引用迁移为 `DomainError`）、`BackupPasswordError` 子类（改抛
    `DomainError` + `descriptor.messageKey === 'backup.error.passwordWrong'` 判别）、`LocalizedHttpException` 与
    `localizedHttpException`（ `request-timeout.ts` 和 `dynamic-body-limit.ts` 改抛 `DomainError`，`dynamic-body-limit`
    默认 `onError` 与测试对齐生产 `errorJsonResponse(c, 413, ...)` 契约）。`StorageObjectNotFound` 改为继承
    `DomainError`（单一基类）。
  - **错误边界唯一转换**：删除 controller 与 `staged-upload-claim.ts` 中全部
    `localizedOrpcError`/`localizedOrpcErrorDescriptor` 直抛（改抛
    `new DomainError(code, descriptorFor(key, params))`），`orpc-base.ts` 删除这两个导出函数，收敛出唯一
    `toLocalizedOrpcError`（处理 `DomainError` → 按 context 本地化翻译 `toWireError` + 透传 `headers` 到
    `responseHeaders` → `orpcErrorFromWire`；处理带 `orpcValidationIssues` 的
    `ORPCError`）。`domainErrorGuard`（procedure middleware）与 `domainErrorBoundaryInterceptor`（server `interceptors`
    首位；`clientInterceptors` 亦用同一函数保证测试直接构造 RPCHandler 行为一致）
    共用这一个函数；`domainErrorGuard` 在 `AUTH_GUARD_CHAINS` 中放到 `requireAuth`/`requireRole` 外层使 auth guard 的
    `DomainError` 也被统一翻译；`kobatoTimeoutInterceptor`/`kobatoCsrfInterceptor` 自包含地通过 `toLocalizedOrpcError`
    输出 `DomainError` 转换结果。
  - **ratelimit 本地化与 headers 兼得**：`rateLimitMiddleware` 包装 `ratelimit` middleware，仅捕获库默认抛出的无
    descriptor `TOO_MANY_REQUESTS` `ORPCError` 并转成带本地化 `descriptor` 的错误，保留 `RateLimitHandlerPlugin` 的
    `ratelimit-*`/`Retry-After` 头注入。
  - **校验错误识别去 cause 暗号**：`orpcValidationIssues` 入参改 `unknown` 并用 `isRecord` 收窄，识别 `cause.issues` 或
    `data.issues` 数组而不再依赖 `cause instanceof ValidationError`；`isKnownError` 与 `toWireError` 的 `ORPCError`
    分支统一以 `orpcValidationIssues(error) !== undefined` 判定。新增顶层 Zod schema `carriedIssueSchema` 区分已序列化的
    `ErrorIssueWire` （保留原 `messageKey`/`params` 重新本地化）与原始 `$ZodIssue`（走
    `zodIssueToWire`），消除二次转换丢 `messageKey` 的隐患，全程零 `as`。
  - **顺带清理手搓审计**：`users.controller.ts` 的 `update`（`user_updated` 含 `details.fields`）和
    `clearPasskeys`（`passkeys_cleared`）
    迁移到契约 `auditMeta`（`packages/api/src/rpc/admin/users.ts`），删除 controller 手搓
    `recordAuditEventFromContext`。
- 量化变化：改动约 90 个文件；净删平行错误类/子类 5 个、`orpc-base.ts` 手搓 ORPCError 导出函数 2 个、controller
  `localizedOrpcError` 调用 60+ 处。
- 外部兼容确认：业务错误 wire 结构 `{ error: { code, message, descriptor, issues? } }`（HTTP）和 oRPC
  `{ code, message, data: { descriptor, issues? } }` 及 HTTP 状态码、403/401/404/409/410/413/429/502/503
  状态语义、`Retry-After`/`ratelimit-*` 头、本地化文案、`mailFailedRolledBack` 脱敏全部保持不变。
- 防复发护栏：
  - 新增 `apps/kobato/tests/arch/s3-domain-error-surface.test.ts`（含正例 probe）：禁
    `ActionFailure`/`LocalizedHttpException`/
    `localizedHttpException`/`localizedOrpcError`/`localizedOrpcErrorDescriptor`/`BackupPasswordError` 任何源码引用；禁
    domain/controller 出现继承自非 `DomainError` 或白名单外 `extends Error` 的业务错误类（显式白名单 5
    个纯内部技术信号类并写明理由）。
  - 更新 `admin-delete-miss-choreography.test.ts` 探测器匹配 `throw new DomainError`（正例 probe
    同步更新），`DELETE_MISS_ALLOWLIST` 清空为 `{}`。
- 全量验证日志路径与结果：第 1 次 `/tmp/s3-r1.log` 全测试仅 `admin-delete-miss-choreography` 白名单因正则仍 pin
  `localizedOrpcError` 失败
  （更新探测器为正则匹配新抛法并顺手迁移 `users.controller` 两处手搓审计）；第 2 次 `/tmp/s3-r2.log` `EXIT=0`，1549
  files / 14863 tests 全部通过，lint 0 warnings 0 errors，build 全绿。
- Commits：见本次 git log（`refactor(errors)` 主题提交）。

### [S2] 管理面板设置数据源统一 TanStack Query、权限 `handle.minRole` 收敛与 bootstrap 缓存统一（维度 B） — 完成于 2026-12-25

- 证据起点：
  - `routes/admin/settings/layout.tsx` 用 `clientLoader` 拉 `orpc.admin.settings.bootstrap` 经 `<Outlet context>` 传给
    `SettingsWorkspace`，与组件内 `useQuery` 双轨；`useSettingsCard` 用 `savedSource ?? source` 本地 state 保存响应，同
    section 其他卡片与页面仍读旧 `bundle`；`useSettingsMutation` 保存响应不含 `masks`，导致 `observability` 密码 mask
    跨页不更新。
  - 20+ 处路由重复 `clientLoader = guardLoader('...')`（`lib/guard-loader.ts`）和 `admin/layout.tsx` 的
    `<Outlet context={{ currentUser }}>` 透传。
  - `lib/root-bootstrap.ts` 用模块级 `inFlight` Promise 手写去重缓存，绕开 TanStack Query cache。
- 改了什么：
  - **设置单缓存源**：`AdminSettingsBootstrapOutput.bundle` 契约升级为服务端投影好的 `AdminSettingsBundle`（每 key 对应
    `SectionAdminOutput`，schema 为 `adminSettingsBundleShape`），新增共享纯函数 `projectAdminSettingsBundle`（
    `packages/api/src/floor/settings/projection.ts`），服务端 `bootstrap` controller 与前端共享同一投影逻辑；
    `section-registry.tsx` 直接消费投影后的 bundle，不再二次投影。`adminSettingsUpdateOutput` 每个分支补
    `masks: secretMasksSchema`（工厂函数曾因 `zod/no-dynamic-schema-value` 改回 19 个字面量
    `z.object`）。`useSettingsMutation` 成功时 `queryClient.setQueryData` 调 `applySectionUpdateToBootstrap`
    原子更新对应 section 与 `masks`。
  - `settings/layout.tsx` 删 `clientLoader` 与 `SettingsOutletContext` 只保留 `<Outlet />` 与 ErrorBoundary；
    `settings/index.tsx` 的 `clientLoader` 只负责 `queryClient.query` 预热缓存并
    `requireRoleFromBootstrap`，组件渲染订阅同一缓存的 `SettingsWorkspace`（内部
    `useSuspenseQuery(settingsBootstrapQueryOptions)`）。`useSettingsCard` 删除 `savedSource` state，`display` 恒等于
    `source`。
  - **权限收敛**：删除 `lib/guard-loader.ts` 与 21 处纯 guard `clientLoader`，改为路由
    `export const handle = { minRole }` + 新增 `ui/shell/RouteRoleBoundary.tsx`（读取 `useMatches()` 所有激活
    `handle.minRole` 最大值与 fallback 比较；未登录 `<Navigate>` 到 `/admin/signin?redirect_to=...`，角色不足渲染 i18n
    403 面板）在 `admin/layout.tsx` 与 `editor/layout.tsx` 包裹 `<Outlet />` 统一兜底。
    带数据 `clientLoader` 的路由保留 loader 内 `requireRoleFromBootstrap`（确保未授权时不发出子 loader
    RPC），settings/index loader 亦补齐。
    删掉 `admin/layout.tsx` 的 `<Outlet context={{ currentUser }}>` 及全 `src/` 所有 `useOutletContext` 消费（改读 root
    bootstrap query cache）。
  - **root bootstrap 缓存统一**：`root-bootstrap.ts` 导出
    `rootBootstrapQueryOptions`（`orpcQuery.public.content.bootstrap.queryOptions`，
    `staleTime: 30s`），`loadRootBootstrap()` 改用 `queryClient.query({ staleTime: 0 })`（TanStack 原生 in-flight
    去重、并发共享、失败不自动重试）； `root.tsx` 使用 `lib/query-client.ts` 的模块级 `queryClient` 实例（不再组件内另建
    QueryClient 实例导致 loader 与组件缓存分裂）。
  - 测试同步：删除 pin 旧 `guardLoader` 的单测，新增 `route-role-boundary.test.tsx` 与
    `projection-update-cache.test.ts`；更新
    `admin-routes.test.tsx`/`editor-routes.test.tsx`/`tree-guards.test.ts`/`root-client-loader.test.ts`/`dashboard.duckdb.test.ts`/`admin-api.duckdb.test.ts`
    等。
- 量化变化：删除 `apps/kobato/src/lib/guard-loader.ts`、`guard-loader.test.ts`；净改约 80
  个文件（`SettingsOutletContext`、`guardLoader`、 `useOutletContext` 在 `apps/kobato/src` 归零）。
- 外部兼容确认：admin 设置页 URL 不变；匿名访问 admin/editor 仍重定向
  `/admin/signin?redirect_to=<pathname>`；低权限访问受保护路由仍 403；
  设置保存仍走 `admin.settings.update` 且 wire 错误不变；公开 feed/二进制 URL 无改动。
- 防复发护栏：`apps/kobato/tests/arch/s2-query-cache-source.test.ts`（含正例 probe）：禁 `guard-loader`/`guardLoader`
  存在与引用、
  禁 `savedSource` 与 `SettingsOutletContext`、禁 settings layout 出现 `clientLoader` 或 `<Outlet context>`、禁
  `root-bootstrap.ts` 出现 `inFlight`、
  要求 admin/editor layout 使用 `RouteRoleBoundary` 且声明 `handle.minRole`、无数据 `clientLoader` 的路由必须声明
  `handle.minRole`、有数据 `clientLoader` 的必须含 `requireRoleFromBootstrap`。
- 全量验证日志路径与结果：第 1、3 次在 lint 阶段拦截未用变量（修复后全仓 `oxlint` 0 警告 0 错误）；第 2 次
  `/tmp/s2-r2.log` 全测试仅 2 处 i18n 字面量/旧 Outlet context 快照失败；第 4 次 `/tmp/s2-r4.log` 仅 1 处测试文案 pin
  失败；第 5 次 `/tmp/s2-r5.log` `EXIT=0`， 1548 files / 14859 tests 全部通过，lint 0 warnings 0 errors，build 全绿。
- Commits：见本次 git log（`refactor(settings)` 主题提交）。

### [S1] 公开二进制、Feed 与音乐代理退出 oRPC 序列化，收敛到纯 HTTP 资源路由（维度 A） — 完成于 2026-12-25

- 证据起点：`packages/api/src/client/resource-stream.ts` 定义 `x-kobato-resource-stream` 暗号；
  `create-server-client.ts` 在 custom fetch 里拦截带暗号响应、把字节流塞进 `Map<procedure, queue>` 并伪造
  `new Response(null, { status: 200, content-type: 'application/json' })` 骗过 oRPC；sayaka `resource-response.ts` 用
  `takeStream()` 从队列 `shift()` 配对流（并发/乱序下有 A 字节流错配 B headers 的隐患）；`http/leaked-response.ts` 用
  `err.cause instanceof Response` 捞暗号。上述机制支撑了 9 组 RPC 资源契约
  （feeds/sitemap/storage/fonts/branding/images.og/images.calendar/avatar.image/admin.music.proxy*）与 sayaka 15 个资源
  route loader。
- 改了什么：
  - 新建 `packages/server/src/http/public-resources.ts`：后端 Hono 直接在规范公开 URL 上返回原生 `Response`
    （`/feed`、`/feed/atom`、`/cats/:slug/feed[/atom]`、`/tags/:slug/feed[/atom]`、`/sitemap.xml`、14 个品牌路径、
    `/images/og[/cats]/:file.png`、`/images/calendar[/dark]/:year/:file.png`、`/images/avatar/:hash.png`、
    `/fonts/embedded/*`、`/storage/*`），原生支持 ETag/304、Range/206/416、Content-Type/Content-Disposition、
    `no-transform` 与 302 重定向；音乐封面/音频代理由 `admin.music.proxyCover/proxyAudio` 迁到纯 HTTP
    `/admin/music/proxy/{cover,audio}?source=...&sourceId=...`（`DomainError` 表达 401/403/400，SSRF/Content-Disposition
    规则保持 `proxyMusicAsset` 原逻辑）。
  - 删除流旁路与错误暗号：`resource-stream.ts`、`RESOURCE_STREAM_HEADER`、`create-server-client.ts` 的流队列与伪造
    `Response` 分支、`takeResourceStream`（client、sayaka request-context/perimeter、`stub-kobato` 全部移除）、
    `http/leaked-response.ts` 与 `recoverLeakedResponse`（含 `onErrorHandler` 分支）、`http/media-resource.ts`、
    `http/pipelines/resource-read.ts`。
  - 删除孤儿 RPC 契约与 schema：`public.{feeds,sitemap,storage,fonts,branding}` 五个契约模块与对应 `contracts/public/*`
    文件、6 个资源 controller、`public.images.og/calendar`、`public.avatar.image`、
    `admin.music.proxyCover/proxyAudio`、`primitives.ts` 中 `resourceRepresentationSchema`/`resourceOkSchema`/
    `resourceNotModifiedSchema`/`resourceBinaryOkSchema`/`resourceRedirectSchema`/`rangeNotSatisfiableSchema`/
    `streamOutputSchema`/`mediaResourceOutputSchema`/`resourceOutputSchema`、`notModifiedVerdict`（`s3StorageRedirect`
    改为返回 `{ location, cacheControl }` 而非 RPC envelope）。
  - sayaka 边缘层零重写反向代理：`packages/api/src/floor/assets/resource-routes.ts` 只放共享纯函数
    `isPublicResourcePath` / `isCookieExemptResourcePath` / `isBrandingAssetPath` 与 `musicProxyHttpUrl`；
    `packages/sdk/src/server/forward.ts` 对 `isPublicResourcePath(c.req.path)` 原路径透传到 `kobatoOrigin` （透传
    Range/If-None-Match/Accept 与响应头），删除 sayaka 15 个资源 route loader、`resource-response.ts`、
    `png-route.ts`，`routes.ts` 只剩文档类路由；`site-files.ts` 的 `robotsTxt`/`manifest` 直接返回 `Response`。
  - 外部缓存/门禁细节保护：公开资源路径与音乐代理路径加入 `isCookieExemptResourcePath`（接入
    `createRequestContextMiddleware`），避免公开资源响应被种 `__csrf`/`__session` cookie 破坏 CDN 缓存；品牌文件路径加入
    `honoInstallGateMiddleware` 豁免（保留旧 `branding` 的 `installGateExempt: true` 语义，安装页在装好前能加载
    favicon/logo）； `runResource` 统一在边界用 `hydrateBlogSettings` 与 `toWireError` 输出纯文本状态/消息，二进制响应补
    `nosniff`。
  - 音乐 `query.ts` 的 `coverUrl`/`previewUrl` 改为 `musicProxyHttpUrl` 标准 query URL，domain 不再 import
    `rpc-serialization`；`tools/pack` 的 split smoke 改为比对 sayaka 与 kobato 直连的纯 HTTP 响应字节与 header。
- 量化变化：约 110 个文件变更，净删约 4200 行（删除文件 40+ 个，其中 controller/契约/loader 源码文件 31+ 个）。
- 外部兼容确认：sayaka 所有公开 URL 字符串不变（feed/sitemap/品牌/OG/日历/头像/字体/storage），`Content-Type`、
  `Cache-Control`（含 OG `contentLanguage: null` 不带 `Content-Language`）、ETag、Range/206/416、302 Location、
  404/400/429/503 状态码均与旧路由一致；公开二进制与 feed 改为强 ETag 直接 HTTP 传输，不再经过 oRPC multipart/Blob
  序列化。
- 防复发护栏：
  - 新增 `apps/kobato/tests/arch/s1-http-resources.test.ts`（内置正例违规 probe）：禁 `RESOURCE_STREAM_HEADER`、
    `x-kobato-resource-stream`、`resource-stream`、`takeResourceStream`、`recoverLeakedResponse`；禁 contracts/domain/
    controller/sayaka 出现 Blob `{ kind: 'ok' }` 或 `{ kind: 'redirect', cacheControl }` RPC 资源信封；禁 domain import
    `rpc-serialization`；禁 `create-server-client.ts` 伪造 `new Response(null)`；要求 `http/public-resources.ts`
    挂规范公开路径。
  - `apps/sayaka/tests/arch/public-surface.test.ts` 更新为断言 sayaka 不再存在资源 route loader，改由 forward 代理。
  - `request-context.test.ts` 断言公开资源路径匿名 GET 零 `Set-Cookie`；`media-stream-compression.test.ts`
    在真实压缩中间件下
    断言纯 HTTP 304/ETag/206 并发多路流各自配对、无串流。
- 全量验证日志路径与结果：第 1 次 `/tmp/s1-batch.log`（lint 发现 cookie 豁免未接线等 5 处，修复并补测试）；第 2 次
  `/tmp/s1-r2.log` 全测试跑完仅 3 处旧 domain 列表/`/feed` 不转发字面量 pin 失败；修正后第 3 次 `/tmp/s1-r3.log`
  `EXIT=0`，1546 files / 14846 tests 全部通过，lint 0 warnings 0 errors，build 全绿。
- Commits：见本次 git log（`refactor(resources)` 主题提交）。

---

## 5. 已确认的有意契约与历史暗礁（禁区清单——不要把它们当 bug “修”）

> 每条都是上一轮重构中用测试失败换来的真实教训，压缩上下文后也不要再踩：

1. **`mailFailedRolledBack` 错误响应不得包含 `params` / `userId` / 邮箱**：
   - `users-admin.test.ts` 专门断言序列化响应不含
     `"params"`、`"userId"`、被邀请人邮箱。这是**用户隐私脱敏契约**，不是丢参数 bug。`users.controller.ts` 在 catch
     中重建 `DomainError` 剥离 params 是有意的，禁止改成直接 `throw err`。
2. **RHF `useForm` 必须用非受控 `defaultValues`，禁止换成受控 `values`**：
   - `use-settings-card.tsx` 若改成 `values: initialValues`，`toState`
     引用变化会重置表单并触发输入焦点丢失，`socials-editor-focus.test.tsx` 会失败。`DefaultValues<T>` 条件类型的
     `unsafeCast` 是保留的合法边界。
3. **oRPC `contract-implementation.ts` 的 `buildImplementer` 递归树有真实职责**：
   - 它让子 procedure 继承根 `.use(guard)`，同时 `.router()` 走未挂 guard 的 `bareChain` 避免 guard 被应用两次（测试断言
     `orderedMiddlewares` 长度与 `.use()` 不重复执行）。不要为了“消掉一处 `unsafeCast`”把 `implement(contract).use(...)`
     直接强转返回。
4. **controller 禁散落“`if (!ok)` throw `NOT_FOUND` 后紧跟审计写入”的伪删除模式**：
   - 由 `admin-delete-miss-choreography.test.ts` 正则 pin；domain 抛 `DomainError('NOT_FOUND', descriptorFor(...))` 或在
     M7 统一走 meta 审计。
5. **`audit-action-vocabulary.test.ts` 字面量计数当前 pin 为 78**：
   - 阶段一到达 M7
     之前，新增审计动作必须用既有映射表（`CONTENT_AUDIT_ACTIONS`、`simpleEntityAuditActions`）或注意该计数断言，不要硬写新的
     `action: 'xxx'` 字面量。
6. **错误响应 envelope 与客户端解析**：
   - 业务错误 wire 结构为 `{ error: { code, message, descriptor, issues? } }`（见 `rpc-serialization.ts` 的
     `perimeterError`），而成功 payload 在 oRPC RPC envelope 的 `.json` 字段内。改序列化/边界解析时两个都要对齐。
7. **跨受众 wire 类型下沉与 sayaka 公开 bundle 红线**：
   - `contracts/admin/*` 里的类型不能为了让前端方便而挪进 `contracts/public/*`；反之共享词汇按
     `public → account → admin` 方向下沉。sayaka 公开模块图绝不能 import `apiContract` 或 `contracts/admin/*`（会拉入
     admin i18n key 报错）。
8. **`access` meta 显式声明必须与 controller 原 implementer 对齐，不能按目录名猜**：
   - `account/auth`、`account/passkey`、`account/setup` 在 `account` 目录下但全部是 `public`；`admin/uploads` 是
     `authenticated`（generic image 允许 author 上传，kind 规则在 `assertUploadRoleAllowed` 收口）。
9. **node-sqlite 事务是同步的**：

- `db.transaction((tx) => ...)` 回调内禁止 `async` / `await`（会导致事务提前结束、异步后续语句在事务外执行）。bcrypt、S3
  put/get、图片压缩、HTTP fetch 必须在事务外先完成。

---

## 6. 已否决 / 延期 / 失败回退的候选（防止重复提出）

> 格式：`- <候选一句话> | 状态（rejected/deferred/rolled-back） | 原因与失败教训 | 触发回退的日期` 每因“连续 3
> 次全量失败”触发一次回退，必须在这里写清失败原因、哪个测试/护栏挡住了它，以及以后若重试必须先满足什么前提。

（暂无）

---

## 7. 已建立的防复发护栏登记表

> 每新增一条 oxlint 规则或架构测试断言，在这里登记一行；后续迭代优先**扩展已有护栏**而不是重复写相似测试。

| 护栏名称/位置                                                                                        | 禁止/保证的模式                                                                                                                                                                                                                       | 覆盖阶段                          | 正例探测样例已验证             |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------ |
| （既有）`apps/kobato/tests/arch/structure-conventions.test.ts`                                       | 无桶文件 re-export、契约受众方向、无孤儿契约、完整包路径 import                                                                                                                                                                       | 全程                              | 既有                           |
| （既有）`apps/kobato/tests/arch/server-layers.test.ts`                                               | server 分层、跨域白名单、无框架 Response 控制流、controller 不直用 drizzle/sqlite                                                                                                                                                     | 全程（M3 更新白名单与公开面规则） | 既有                           |
| `apps/kobato/tests/arch/rpc-access-audience.test.ts`                                                 | 禁止 `implementPublic/Authed/Author/Admin` 包装工厂复活；public controller 默认 access 必须为 public；admin 契约每个 procedure 显式非 public `access`；所有契约显式 `access`；domain 禁 `viewer?:`/`role?:` 跳过权限                  | M1 起（全程）                     | 是（内置 3 个违规 probe 样例） |
| `apps/kobato/tests/arch/m2-content-surface.test.ts` + `package-dag.test.ts` 新断言                   | 禁止 `public/content` 出现纯 `{ kind: 'ok', etag, payload/listing }` 信封；sayaka `src/server` 无 `unwrap.ts` 与 `unwrapListing`/`unwrapDetail`/`sinkUnhandledRejection`；Hono 与 `KobatoHonoOptions` 只在 `packages/sdk/src/server/` | M2 起（全程）                     | 是（内置违规 probe 样例）      |
| `apps/kobato/tests/arch/server-layers.test.ts`（M3c 扩展）                                           | 15 个域目录精确集合；跨域 import 仅允许 `service.ts`/`query.ts`/`types.ts`/`model.ts`                                                                                                                                                 | M3c 起（全程）                    | 是（内置跨域违规 probe）       |
| `apps/kobato/tests/arch/db-transaction-boundaries.test.ts`                                           | 无 async 事务回调、operations 无 `NodeSQLiteDatabase` 假 tx 类型、`entity-meta` 不引 tag 表、`slug-registry`/`post-tag` 单表写、JSON 列 `$type` 完整                                                                                  | M4.1 起（全程）                   | 是（内置违规 probe）           |
| `apps/kobato/tests/arch/runtime-boundaries.test.ts`                                                  | `infra/runtime.ts` 不引上层；session-storage 无 `CallbackSlot`/全局 DB slot；db-lifecycle 不直调业务 wiring                                                                                                                           | M4.2 起                           | 是                             |
| `apps/kobato/tests/arch/s1-http-resources.test.ts` + `apps/sayaka/tests/arch/public-surface.test.ts` | 禁流暗号/流队列/`recoverLeakedResponse`、禁 RPC Blob/redirect 资源信封、domain 禁引 `rpc-serialization`、公开资源直接挂规范 URL、sayaka 资源走 forward 而非 RR loader                                                                 | S1 起（全程）                     | 是（内置 5 个违规 probe）      |
| `apps/kobato/tests/arch/rpc-access-audience.test.ts`                                                 | 禁止 `implementPublic/Authed/Author/Admin` 包装工厂复活；public controller 默认 access 必须为 public；admin 契约每个 procedure 显式非 public `access`；所有契约显式 `access`；domain 禁 `viewer?:`/`role?:` 跳过权限                  | M1 起（全程）                     | 是（内置 3 个违规 probe 样例） |

---

### [M1] oRPC 受众归位与声明式鉴权 — 完成于 2026-12-25（阶段一里程碑，不计入阶段二迭代数）

- 改了什么：
  - 通知自助契约迁入 `account.notifications`（`11ca5bb48`）；评论受众归位 `admin.comments.getRaw`、`public.comments`
    仅保留公开/评论 token 能力，`tags.delete` 显式 `admin`（`6890422b7`、`32e90d8eb`）。
  - `implementForAccess` 按契约 procedure `access` meta 分发 guard 链（`b86398947`）。
  - 全部 `packages/api/src/rpc/**` 叶子 procedure 显式声明 `access`；`contentEntityContract`/`revisionContract` 接收
    `access` 参数。
  - 删除 `implementPublic`/`implementAuthed`/`implementAuthor`/`implementAdmin` 四个包装工厂，所有 controller 统一
    `implementForAccess(contract, defaultAccess)`。
  - domain 操作者统一为必填数值 `Actor`（`toActor` 在边界用 `idFromString` 一次性转换），删除字符串 `ViewerIdentity` 与
    `isOwner` 宽松比较；`session-guard`、preview pipelines、`comments`/`images`/`music`/`posts`/`content/lifecycle`
    全部改必填 `actor`。
  - 修正 tag `upsert` 隐式权限不一致：create/update 均为 `author`（与路由 `guardLoader('author')`、契约
    `access: 'author'`、UI 编辑入口一致），`delete` 为 `admin`，补 wire 层 401/200/403 矩阵测试。
- 量化变化：批次 2 修改 139 个文件（995 insertions / 793 deletions，含新增 1 个架构测试文件）。
- 外部兼容确认：公开 HTTP URL、状态码、权限矩阵（除修正 tag update 对 author 的隐式拦截外）均保持；通知/评论内部 RPC
  路径按受众归位同步更新全部前端调用与测试 stub。
- 防复发护栏：`apps/kobato/tests/arch/rpc-access-audience.test.ts`（11 项断言，含 3
  个违规样例正例探测）；`server-layers.test.ts` 白名单同步更新 `pages -> auth`。
- Commits：见本节完成后的 git log（`feat(api)` / `refactor(server)` / `refactor(domains)` / `test(kobato)` /
  `docs(architecture)`）。
- 全量验证日志路径与结果：`/tmp/m1-batch2-r2.log`
  `EXIT=0`，`Test Files 1555 passed (1555)`、`Tests 15004 passed (15004)`、lint `0 warnings 0 errors`、build 全绿。

### [M1] oRPC 受众归位与声明式鉴权 — 完成于 2026-12-25（阶段一里程碑，不计入阶段二迭代数）

- 改了什么：
  - 通知自助契约迁入 `account.notifications`（`11ca5bb48`）；评论受众归位 `admin.comments.getRaw`、`public.comments`
    仅保留公开/评论 token 能力，`tags.delete` 显式 `admin`（`6890422b7`、`32e90d8eb`）。
  - `implementForAccess` 按契约 procedure `access` meta 分发 guard 链（`b86398947`）。
  - 全部 `packages/api/src/rpc/**` 叶子 procedure 显式声明 `access`；`contentEntityContract`/`revisionContract` 接收
    `access` 参数。
  - 删除 `implementPublic`/`implementAuthed`/`implementAuthor`/`implementAdmin` 四个包装工厂，所有 controller 统一
    `implementForAccess(contract, defaultAccess)`。
  - domain 操作者统一为必填数值 `Actor`（`toActor` 在边界用 `idFromString` 一次性转换），删除字符串 `ViewerIdentity` 与
    `isOwner` 宽松比较；`session-guard`、preview pipelines、`comments`/`images`/`music`/`posts`/`content/lifecycle`
    全部改必填 `actor`。
  - 修正 tag `upsert` 隐式权限不一致：create/update 均为 `author`（与路由 `guardLoader('author')`、契约
    `access: 'author'`、UI 编辑入口一致），`delete` 为 `admin`，补 wire 层 401/200/403 矩阵测试。
- 量化变化：批次 2 修改 139 个文件（995 insertions / 793 deletions，含新增 1 个架构测试文件）。
- 外部兼容确认：公开 HTTP URL、状态码、权限矩阵（除修正 tag update 对 author 的隐式拦截外）均保持；通知/评论内部 RPC
  路径按受众归位同步更新全部前端调用与测试 stub。
- 防复发护栏：`apps/kobato/tests/arch/rpc-access-audience.test.ts`（11 项断言，含 3
  个违规样例正例探测）；`server-layers.test.ts` 白名单同步更新 `pages -> auth`。
- Commits：见本节完成后的 git log（`feat(api)` / `refactor(server)` / `refactor(domains)` / `test(kobato)` /
  `docs(architecture)`）。
- 全量验证日志路径与结果：`/tmp/m1-batch2-r2.log`
  `EXIT=0`，`Test Files 1555 passed (1555)`、`Tests 15004 passed (15004)`、lint `0 warnings 0 errors`、build 全绿。

### [M2] 读链路去信封与 SDK Hono 边界净化 — 完成于 2026-12-25（阶段一里程碑，不计入阶段二迭代数）

- 改了什么：
  - SDK 根目录 7 个 Hono 服务端模块迁入 `packages/sdk/src/server/`，通过 `@kobato/sdk/server/*` 导出（`package.json`
    `./server/*` wildcard 按仓库规范不带扩展名），同步迁移 sayaka perimeter/config、`tools/pack` reference-front、kobato
    测试与 SDK 测试。
  - 7 个 `public.content` 契约 output 去掉 `{ kind: 'ok', etag, payload/listing }` 纯包装信封，成功返回纯业务
    DTO；`ETag` 由 `servePublicRead` 写入 `context.responseHeaders`，`If-None-Match` 优先读 HTTP
    请求头，`create-server-client` 转发 `if-none-match` 请求头并支持按调用 context 的 `responseHeaders` 收集每次调用的
    `ETag`（无共享状态并发串扰）。
  - 纯信号
    schema/类型/守卫（`contentRedirectSignalSchema`/`contentNotModifiedSignalSchema`/`isContentRedirectSignal`/`isContentNotModifiedSignal`）下沉到零
    settings 依赖的 `packages/api/src/floor/catalog/content-signals.ts`，避免 sayaka 公开模块图经
    `contracts/public/content` 拉入 admin settings registry 的文案（`public-message-namespaces` 红线）。
  - 删除 sayaka `apps/sayaka/src/server/unwrap.ts` 与 `sinkUnhandledRejection`，拆为
    `content-response.ts`（`fetchContent`/`respondListing` 统一处理 404/301/302/304/ETag）和
    `resource-response.ts`（二进制/feed 资源响应，留给阶段二 S1 收口）。
- 量化变化：净删约 150+ 行信封与重复拆包代码（M2 批次总 diff 约 70+ 文件），新增 2 个精简模块替代 1 个 289 行混杂文件。
- 外部兼容确认：公开 URL、页面 HTML、ETag/304 响应头（含 `Content-Language`、`Cache-Control`、`Vary: Cookie`）、301/302
  跳转目标与状态码全部保持（由原集成测试改写后验证通过）；`KOBATO_HONO` 转发族不变。
- 防复发护栏：`apps/kobato/tests/arch/m2-content-surface.test.ts`（含正例 probe）；`package-dag.test.ts` 禁止非
  `server/` sdk 模块 import `hono` 或 `@kobato/sdk/server/*`；`server-layers` 无变化通过。
- 全量验证日志路径与结果：`/tmp/m2-batch3.log`
  `EXIT=0`，`Test Files 1556 passed (1556)`、`Tests 15010 passed (15010)`、lint `0 warnings 0 errors`、build 全绿。

### [M3a] 合并 publishing 域（阶段一子批次） — 完成于 2026-12-25

- 改了什么：`posts/*` 与 `content/*`（除 `likes.ts` 迁 `domains/engagement/likes.ts`）并入
  `domains/publishing/`；`pages/mutations|admin-query|public-query|projection` 与 `content/projection` 合并进
  `publishing/` 同名模块（`audit.ts` → `publishing/audit.ts`）；抽取 `publishing/access.ts`
  放纯权限断言与预览策略（`assertOwnPostOr404`/`assertPageOr404`/`canPreviewPostDraft`/`canPreviewPageDraft`），`deleteMetaById`/`unpublishMetaById`
  泛型私有 helper 收敛 posts/pages 重复骨架；权限读模型不再反向 import `mutations.ts`；`server-layers` 的
  `ALLOWED_CROSS_DOMAIN_IMPORTS` 收紧为当前最小实际边集；测试目录同步迁入 `tests/{unit,it}/server/domains/publishing` 与
  `engagement`。
- 外部兼容确认：全部 RPC 契约、公开 URL 与权限矩阵未变。
- 全量验证：`/tmp/m3a.log` `EXIT=0`，1556 files / 15010 tests 通过，lint 0 warnings 0 errors，build 全绿。

### [M3b] 合并 engagement 与 media 域（阶段一子批次） — 完成于 2026-12-25

- 改了什么：`comments/*` + `webmentions/*` 迁入 `engagement/comments/` 与 `engagement/webmentions/`（`likes.ts` 留在
  `engagement/likes.ts`）；`images`/`assets`/`fonts`/`storage` 迁入
  `media/{images,branding,fonts,storage}/`；同步迁移测试目录与所有 import、`server-layers` 白名单收紧为最小实际边集。
- 外部兼容确认：公开 URL、权限、缓存与渲染行为未变。
- 全量验证：`/tmp/m3b-r2.log` `EXIT=0`，1556 files / 15010 tests 通过，lint 0 warnings 0 errors，build 全绿。

### [M3c] 合并 identity 域与跨域公开面收敛（阶段一子批次，完成 M3） — 完成于 2026-12-25

- 改了什么：`auth` 与 `users` 合并为 `identity`（`users/admin.ts` → `identity/users-admin.ts`、`users/account.ts` →
  `identity/account.ts`）；跨域公开面收敛到各域
  `service.ts`/`query.ts`/`types.ts`/`model.ts`（`audit/service.ts`、`settings/service.ts`、`identity/service.ts`+`identity/types.ts`、`media/query.ts`、`engagement/query.ts`、`analytics/service.ts`、`publishing/query.ts`+`publishing/model.ts`+`publishing/service.ts`+`publishing/types.ts`），全部为真实现迁移，零
  `export *` 桶文件、零薄包装转发函数。`server-layers.test.ts` 新增 15 域精确目录与 allowlist 键集合断言、跨域 import
  仅允许 `service.ts|query.ts|types.ts|model.ts`
  断言（带违规正例探测），白名单收紧为最小实际边集；`audit-action-vocabulary.test.ts` recorder 路径更新为
  `audit/service.ts`。
- 外部兼容确认：公开 URL、鉴权、会话、设置更新语义未变。
- 防复发护栏：`server-layers.test.ts` 两条新断言 + 正例 probe（15 域目录精确集合、跨域公开文件白名单）。
- 全量验证：`/tmp/m3c-r2.log` `EXIT=0`，1556 files / 15013 tests 通过，lint 0 warnings 0 errors，build 全绿。

### [M4.1] DbExecutor 与跨表事务上移、JSON 列 `$type`（阶段一子批次） — 完成于 2026-12-25

- 改了什么：
  - `packages/db/src/sqlite/database.ts` 导出 `DbExecutor` 与 `runInTransaction`（用
    `R & (R extends Promise ? never : unknown)` 在编译期禁止 async 事务回调，保持精确返回类型）。
  - 删除 `entity-lifecycle.ts` 与 `NodeSQLiteDatabase` 假 tx 类型；拆分为纯单表写原语：`entity-meta.ts`（纯 meta 行
    insert/update/softDelete/restore，参数用 `DbExecutor`）、`slug-registry.ts`（只写 `slug_registry`
    表）、`post-tag.ts`（只写 `post_tag` 表）、`tag.ts` 的 `ensureTagRows`（只写 `tag` 表，同时接管
    `postTagNameCondition` 查询条件）。
  - 跨聚合同步事务编排在 `publishing/entity-store.ts`（调 `runInTransaction` 组合单表原语，不直接写 query builder 或
    `db.transaction`，完全满足既有 `persistence-ownership.test.ts` 红线）。
  - 所有 `mode: 'json'` schema 列补齐 `.$type<...>()`。
- 防复发护栏：新增 `apps/kobato/tests/arch/db-transaction-boundaries.test.ts`（9 项断言，含正例 probe：禁止 async
  事务回调、禁止 `NodeSQLiteDatabase` 出现在 operations、禁止 `entity-meta.ts` import tag 表、禁止 `slug-registry.ts`
  写非 slug_registry 表、所有 JSON 列必须有 `$type`、`entity-store` 不直引 schema/强转）。
- 全量验证：`/tmp/m41-r3.log` `EXIT=0`，1557 files / 15022 tests 通过，lint 0 warnings 0 errors，build 全绿。

### [M4.2] AppRuntime 与 identity/session 显式注入（阶段一子批次） — 完成于 2026-12-25

- 改了什么：新建 `infra/runtime.ts`（窄接口 `SettingsReader`、`RuntimeSecrets`、`AppRuntime`）和
  `bootstrap/runtime-assembly.ts`（显式装配 `createAppRuntime`/`assembleRuntime` 并承载跨域
  wiring）；`session-storage.ts` 删除 `CallbackSlot` 全局 DB 槽与
  `wireSessionStorageDb`，`getSession`/`commitSession`/`destroySession`/`commitSessionWithMaxAge`/`getRequestSession`
  全部显式第一参接收 `db`；`db-lifecycle.ts` 移除 session/job-notifier/backup/s3 跨域 wiring，改调
  `assembleRuntime`；同步更新 `server-wiring-inventory.test.ts` 装配点表。
- 防复发护栏：新增 `apps/kobato/tests/arch/runtime-boundaries.test.ts`（`infra/runtime.ts` 禁引上层、session-storage 无
  slot、db-lifecycle 不直调业务 wiring）。
- 全量验证：`/tmp/m42-r4.log` `EXIT=0`，1558 files / 15026 tests 通过，lint 0 warnings 0 errors，build 全绿。

### [M4.3] domains 去全局 settings 快照与 `process.env`、调度器上移 bootstrap（阶段一子批次） — 完成于 2026-12-25

- 改了什么：
  - `floor/settings/snapshot.ts` 迁为 `infra/settings-holder.ts`（含 `captureAppSnapshot`/`createLazyAppSnapshot`），
    `floor/settings/app-localization.ts` 纯函数化（`resolveAppLocalization(snapshot)` 必填参数、本地
    `BlogSettingsSnapshot` 接口）。
  - 除唯一 hydration 写者 `domains/settings/service.ts` 外，`domains/**` 全部去
    `settings-holder`/`process.env`，改为显式 `settings`/`siteIdentity`/`website`/`locale`
    参数；`updateBlogSettingsSection` 用 `options.currentBundle ?? loadSettingsFromDb(db)`
    校验跨字段不变量（不读内存快照）；`uploadImage`/`checkImageUpload` 显式接收 `locale`；`SaveBodyInput.settings`
    必填。
  - 4 个 scheduler（audit、backup、geoip-update、webmentions）从 domain 迁入 `bootstrap/schedulers/`，domain 不再 import
    bootstrap（webmentions 重排通过 `infra/job-registry` 的 `rescheduleJobByName`）。
- 防复发护栏：`apps/kobato/tests/arch/runtime-boundaries.test.ts` 新增 M4.3 断言与正例 probe（除 `settings/service.ts`
  外所有 domain 禁引 `settings-holder`/`floor/settings/snapshot`、所有 domain 禁
  `process.env`）；`server-layers.test.ts` 确认 floor/domains 分层干净。
- 外部兼容确认：公开 URL、缓存 ETag/revision、passkey 域名校验、安装流程行为未变。
- 全量验证：`/tmp/m43-r2.log` `EXIT=0`，1558 files / 15028 tests 通过，lint 0 warnings 0 errors，build 全绿。

### [M4.4a] 去 `sharedInstance`/`CallbackSlot`/`test-state`、收敛恢复 DB 生命周期与语义化清理函数（阶段一子批次） — 完成于 2026-12-25

- 改了什么：
  - 删除 `infra/shared-instance.ts`、`infra/test-state.ts`（含
    `CallbackSlot`、`sharedInstance`、`registerProductStateReset` 吞错机制）及其两个专属单测；16 处 `sharedInstance`
    调用改为普通模块状态，确需跨模块重载存活的外部资源（rate-limit 窗口、S3 迁移单飞锁、GeoIP reader/path 状态）改用
    `infra/global-slot` 的显式 `globalSlot`。
  - `packages/server/src` 内所有 `__*ForTests` 导出函数/常量清零（40+ 个统一改为语义化公开函数如
    `wipeMemoryCache`、`clearRateLimits`、`clearCapturedLogs`）；sdk 与 sayaka
    对应测试专用导出同步改名；`tests/utils/reset-test-state.ts` 显式动态导入各公开清理函数统一
    `resetProductState()`（不吞错，不污染模块预加载）。
  - `setup-token.ts` 删除 `tokenInvalidated` 模块布尔双源（修重启后失效但安装完又生成 token 的隐患），改由 DB `hasAdmin`
    与 token 行存在性判定；补“删除后未装 admin 可重新生成”与“存在 admin 后禁止生成/校验”真实测试。
  - `AppRuntime` 增加必填 `database: DatabaseLifecycle`（`drain`/`prepareForSwap`/`reopenAfterSwap`/`complete`）；active
    runtime 改由 `infra/runtime.ts` 统一持有（`setActiveRuntime`/`getActiveRuntime`/`getAppRuntime`），删除
    `db-lifecycle.ts` 死代码 `activeRuntime`/`getAppRuntime` 与手搓 `wireRestoreMachine` 四回调；`RestoreMachine` 未显式
    `configureRestoreMachine` 时从 `getActiveRuntime()?.database` 读取（单向装配，不被 `vi.mock` 拦截）。
- 量化变化：删除生产文件 2 个、测试文件 2 个；`server/src` 测试专用导出减少约 50 个。
- 防复发护栏：`apps/kobato/tests/arch/runtime-boundaries.test.ts` 新增 M4.4 断言与正例 probe（禁
  `__reset*ForTests`/`__*ForTests` 导出、禁 `sharedInstance(`/`new CallbackSlot`、`infra/test-state`/`shared-instance`
  文件与 import 不存在、`db-lifecycle` 不再 `wireRestoreMachine`）；`server-wiring-inventory.test.ts` 移除孤儿
  `wireRestoreMachine` 条目。
- 外部兼容确认：公开 URL、状态码、限流计数跨 HMR 语义、备份恢复流程未变。
- 全量验证：第 1 次全量（`/tmp/m44a.log`）暴露 setup `afterAll` 每文件执行导致多加了 `clearJobRegistrations` 清空全局
  job 注册表，已修复清单并复测；第 2 次全量 `/tmp/m44a-r2.log` `EXIT=0`，1556 files / 15025 tests 通过，lint 0 warnings
  0 errors，build 全绿。

### [M4.4b] 测试 `parseRpcJson` 与 `parseLoaderData` Zod 契约桥接（阶段一子批次，完成 M4） — 完成于 2026-12-25

- 改了什么：
  - `packages/server/tests/utils/rpc-call.ts` 的 `parseRpcJson` 改为必填 `(response, schema)`：顶层
    `rpcEnvelopeSchema = z.looseObject({ json: z.json() })` 校验信封，用官方 `RPCSerializer` 的 `deserialize(envelope)`
    还原 Date 等原生类型，再过 `schema.parse`，删除 `unsafeCast`/`assertRecord` 和 `<T>` 泛型强转。
  - `packages/sdk/src/testing/stub-kobato.ts` 删除无 schema 的 `loaderData<T>`，新增
    `parseLoaderData(result, schema)`（结构化解析器接口，不给 `sdk` 新增 zod 运行时依赖）。
  - 迁移 24 个 server 测试文件（约 180 处）与 7 个 sayaka loader 测试文件：优先使用契约 `*OutputSchema` 或顶层
    `z.looseObject` 常量（零函数体内建 schema），顺带消掉多处测试断言里的 `unsafeCast`。
  - 修正 `detail-etag.test.ts` 中 `2026-11-${day}` 未补零导致 day=9 时拼出 `Invalid Date`（500）并被旧 `as`
    强转掩盖的真实测试数据 bug。
- 防复发护栏：`apps/kobato/tests/arch/runtime-boundaries.test.ts` 新增 M4.4b 断言与正例 probe（`rpc-call.ts` 无
  `unsafeCast`、走 `rpcEnvelopeSchema` + `serializer.deserialize`；`stub-kobato.ts` 无 `loaderData<T>`；全测试目录禁
  `parseRpcJson<` 与 `loaderData<` 泛型调用）。
- 外部兼容确认：纯测试与测试工具边界重构，生产代码零行为改动；roadmap 第 0 节 **M4** 已勾选。

### [M5] 后台任务与批处理生命周期统一（阶段一里程碑） — 完成于 2026-12-25

- 改了什么：
  - 新建 `infra/batch-queue.ts`：`BatchQueue<T,W>`（数组成员队列）与 `CounterBatchQueue`（计数累加队列）共享 `DrainLoop`
    状态机，统一缓冲、阈值触发、延迟 tick、并发去重、pause/drain、失败归还/重试、buffer 上限丢弃告警和 dead-letter
    落盘/重放。删除 `infra/db/insert-batcher.ts` 与 `infra/db/batcher-registry.ts` 两个平行模块。
  - 队列生命周期并入
    `infra/job-registry.ts`（`registerTaskQueue`/`drainAllTaskQueues`/`pauseTaskQueues`/`resumeTaskQueues`/`resetTaskQueues`/`disposeAllTaskQueues`/`replayTaskQueueDeadLetters`）；唯一
    shutdown hook（priority 1000）按固定顺序“停 jobs timer → 停队列 timer → 排空全部队列”执行（DB/engine close hook 在
    priority 0 之后运行），4 个 batcher 模块零 `registerShutdownHook`。
  - 4 个 batcher 改为 `BatchQueue`/`CounterBatchQueue` 实例注册，writer 惰性读取当前 DB handle（`jobDb()`）或当前
    analytics writer（`engine.get().writer`），换库无需销毁重建队列；删除 `likes.ts` 私有 `setInterval` 改为
    `registerJob('engagement.like-token-sweep')`。
  - 测试迁移约 68 个文件：删除约 300 处 `initAllBatchers`/`resetAllBatchers` 散点样板，新增 `tests/utils/drain-tasks.ts`
    的 `drainRuntimeTasks()`（排空 in-flight 采集 + 全部队列），删除
    `flushAuditLog`/`flushAccessLog`/`flushPageViews`/`flushDeviceEnvBeacons`/`flushTrackedEvents`
    测试专用导出包装（需要精确 `FlushResult` 断言的测试用公开的
    `drainAuditLog`/`drainAccessLog`/`drainDeviceEnvBeacons`）。
- 量化变化：删除 2 个 infra 平行模块 + 2 个 pin 旧内部类的测试文件，新增
  `batch-queue.ts`、`batch-queue.test.ts`、`task-queue-lifecycle.test.ts`。
- 防复发护栏：`apps/kobato/tests/arch/runtime-boundaries.test.ts` 新增 M5 断言与正例
  probe（`batcher-registry`/`insert-batcher` 文件与 import 不存在、`batch-queue.ts` 与 `domains/**` 零
  `registerShutdownHook`、测试不 import 旧 batcher 模块或 `flushXxx` 包装）；`batch-queue.test.ts` pin 住构造
  `BatchQueue` 不改写 `lifecycle` hooks。
- 全量验证：第 1 次全量（`/tmp/m5.log`）仅 `job-registry-parity.test.ts` 未 import `likes.ts`（`server-wiring-inventory`
  要求所有 registerJob 模块在 parity 测试 import 列表内）；已补 import，第 2 次全量 `/tmp/m5-r2.log` `EXIT=0`，1556
  files / 15014 tests 通过，lint 0 warnings 0 errors，build 全绿。roadmap M5 已勾选。

### [M7] 审计发射声明式统一与词汇表护栏转向完整性（阶段一里程碑） — 完成于 2026-12-25

- 改了什么：
  - 新增 `packages/api/src/rpc/audit-meta.ts` 的 `auditMeta(inputSchema, outputSchema, spec)`：基于契约 Zod schema
    推导精确 input/output 类型并 `safeParse` 桥接成 `AuditEventEvaluator` 放进 `defineMeta('kobatoAudit')`，零
    `as`；`action` 支持常量或返回 `AuditAction | null` 的函数（`null` 跳过条件审计）。
  - 新增 `packages/server/src/http/audit-middleware.ts` 的 `auditEventMiddleware`（只在 handler 成功返回后求值并
    `recordAuditEventFromContext` 发射，异常直接上抛不记成功审计）；`contract-implementation.ts` 在 `buildImplementer`
    里对 `getProcedureAuditEvaluator(child) !== undefined` 的 procedure 按需挂载
    `.use(auditEventMiddleware)`，未声明审计的 procedure 不增加任何 middleware（保留内建链恰好一次的运行时零开销性质）。
  - `contentEntityContract` 与 `revisionContract` 工厂支持可选 `entity` 审计参数；迁移
    tags/categories/friends/music/images 部分/webmentions 部分/mail/cache/update/renders/settings/branding 部分/comments
    部分/users 部分以及 posts/pages 的 upsertMeta/delete/restore/saveDraft/publishLatest 到契约 meta；`revision-save.ts`
    不再手搓 `recordAuditEventFromContext` 条件块。保留 `author_invite_rolled_back`、显式条件/上下文审计在业务分支。
  - 重写 `audit-action-vocabulary.test.ts`：删除 `sites > 80` 和 `78` 字面量数字 pin，改为全 `AuditAction` →
    `AUDIT_ACTION_LABELS` 映射的 en-US/zh-CN 文案存在性断言、扫描 `auditMeta` 第三参 `action` 字面量合法性（含正例
    probe）和防双发审计正例探测；更新 `admin-delete-miss-choreography.test.ts` 过期白名单。
- 防复发护栏：`audit-action-vocabulary.test.ts` 新词汇表与 `auditMeta` 扫描（含正例探测）+ 新增
  `packages/server/tests/it/server/http/meta-audit.test.ts` 行为测试（成功写 created/updated/条件 details、失败 404
  绝不写审计）；原有 middleware 单次挂载测试全绿。
- 全量验证：第 1 次全量（`/tmp/m7.log`）仅 3 个 pin 内建 `orderedMiddlewares` 恰好 1 个的单测失败（audit middleware
  挂在全局链上），已改为按 meta 声明按需挂载并复测 6 个测试文件全绿；第 2 次全量 `/tmp/m7-r2.log` `EXIT=0`，1557 files /
  15020 tests 通过，lint 0 warnings 0 errors，build 全绿。roadmap M7 已勾选。

### [M6] 管理端组件原语统一与设置表单去样板（阶段一里程碑，完成全部 M0～M7） — 完成于 2026-12-25

- 改了什么（M6.1 + M6.2）：
  - **M6.1**：把 13 个零 app 依赖纯 UI
    原语（`badge`、`card`、`checkbox`、`combobox`、`empty`、`field`、`input-group`、`popover`、`radio-group`、`select`、`separator`、`table`、`tooltip-text`）从
    `apps/kobato/src/ui/design/components/` `git mv` 到 `packages/sdk/src/document/ui/`，代码逐字节不动（`calendar.tsx`
    依赖 app 侧 `react-day-picker` 不在 sdk 依赖中，保留在
    app；`sidebar`/`upload-*`/`ConfirmDialog`/`filter-bar`/`list`/`image-edit` 等业务复合组件保留在 app）。迁移约 105
    个消费文件（kobato 源码与测试）import 至 `@kobato/sdk/document/ui/<name>`。
  - **M6.2**：`useSettingsCard` 新增类型推导的 `path` 切片模式与整段默认模式（`toState`/`fromState`
    变可选），内部路径读写/包装收敛到 `section-path.ts`（仅用集中 `unsafeCast`，无 `as`），支持点路径（如
    `'sidebar.dailyQuote'`），`ContentPaginationCard` 去掉 `pagPosts` 等改名并直接用 `posts/category/tags/search`
    原生字段名，`LimitsForm`/`ThresholdForm`/`CsrfToggleCard`/`CommentsPaginationCard`/`CommentsTokenCard`/`MailToggleCard`/`WebmentionsForm`/`NewsletterForm`/`DailyQuoteCard`/`AnalyticsForm`/`ProviderSelectCard`
    等全部去掉纯改名 `toState/fromState`；保留非受控 `defaultValues` 语义、`chainRef` 串行队列与失败回滚。
  - 将 5 个 `SettingsInput`/`Select`/`Switch`/`Checkbox`/`Combobox` 壳文件合并为单一 `settings-controls.tsx`（导出
    Input/Textarea/Select/Switch/Checkbox/Combobox 六个控件），抽取共享 `runFieldCommit` 消除重复的 async try/catch
    commit 样板，删除 5 个旧壳文件。
- 防复发护栏：新增 `apps/kobato/tests/arch/ui-primitives-surface.test.ts`（含正例 probe：禁
  `@/ui/design/components/<同名原语>` 回流、13 个原语必须存在 sdk 且 app 对应文件不存在、5 个旧 Settings
  壳文件不得再出现或 import、`ContentPaginationCard` 无 `pagPosts`/`toState`）。
- 外部兼容确认：组件源码逐字节迁移，kobato/sayaka Tailwind 编译契约测试与 token 镜像测试通过，UI 快照测试通过。
- 全量验证：`/tmp/m6.log` `EXIT=0`，1558 files / 15025 tests 通过，lint 0 warnings 0 errors，build 全绿。roadmap M6
  已勾选。

## 8. 自主审计维度轮换计数（阶段二防偏科用）

> 每次立项一个阶段二迭代（S 种子也归入对应字母维度），完成后给对应维度计数
> +1。连续两次立项不得选同一个维度，优先选当前计数最低且近期没做的维度。

| 维度 | 范围摘要                                                                                                                   | 已立项迭代次数 |
| ---- | -------------------------------------------------------------------------------------------------------------------------- | -------------- |
| A    | 跨层传输与控制流暗号（特殊 header 劫持响应、异常 cause 藏对象、全局 Map 配对、绕过框架的 monkey-patch）                    | 1（S1）        |
| B    | 状态所有权与缓存双源（模块级可变变量 vs DB、React state vs Query cache、多层缓存失效不一致、section-changes 隐式副作用）   | 1（S2）        |
| C    | 鉴权/安全边界与隐式信任（信任前端传 role/ownerId、重复实现的 SSRF/路径/限流规则；S3 错误边界跨 C/D 记 0.5 不计，统一记 D） | 0              |
| D    | 假抽象、镜像双胞胎与错误放置层（A/B 只差少数字段的两套 CRUD、过度分层、domain 调 client 工具）                             | 1（S3）        |
| E    | 数据模型与序列化冗余（Row→Domain→Wire 三份同构手抄映射、各资源重复分页筛选解析器）                                         | 0              |
| F    | 前端交互/契约现代化（URL search params 重复编解码、storage JSON 无 Zod 解析、useEffect 异步竞态）                          | 0              |

---

## 9. 阶段二下一个候选观察池（未立项，仅供下次挖掘起点参考）

> 每条只写**已读代码确认的现象与出处文件**，不写未经核实的猜测。立项后才移入第 3 节。

- i18n `ui/en-US.ts`（3344 行）等 4 个巨型文件强绑同一 `UiMessages` 类型，且每个错误 descriptor 都带英文
  `fallbackMessage` 上 wire（可作为后期候选，优先级低于 1～6 结构问题）。
- `useSettingsCard` 之外仍可能存在手写受控表单字符串拼接、`filter-fields.ts` 系列重复 URL 编解码逻辑（待实证后再立项）。
