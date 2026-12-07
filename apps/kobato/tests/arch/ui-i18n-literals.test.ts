import {
  applyAllowlist,
  scanI18nLiterals,
  scanSourceForI18nLiterals,
  type ScanAllowlistEntry,
} from '@tests/arch/i18n-literals'
import { expectLivePaths } from '@tests/arch/repo-files'
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const SCAN_ROOTS = [
  'apps/kobato/src',
  'apps/sayaka/src',
  'packages/inkling/src',
  'packages/document/src',
  'packages/db/src',
  'packages/server/src',
  'packages/api/src/contracts',
  'packages/sdk/src/browser',
  'packages/api/src/floor',
  'apps/kobato/src/ui/design',
] as const

const ALLOWLIST: readonly ScanAllowlistEntry[] = [
  { path: 'packages/api/src/floor/i18n/locales.ts', rules: ['hardcoded-locale', 'han-literal'] },
  { path: 'packages/api/src/floor/i18n/catalog.ts', rules: ['hardcoded-locale'] },
  { path: 'packages/server/src/floor/i18n/server-catalog.ts', rules: ['hardcoded-locale'] },
  { path: 'packages/api/src/floor/settings/format.ts', rules: ['hardcoded-locale'] },
  { path: 'apps/sayaka/src/ui/LikeActions.tsx', rules: ['hardcoded-locale'], text: 'zh_cn' },
  {
    path: 'apps/sayaka/src/ui/comments/CommentReplyForm.tsx',
    rules: ['jsx-text', 'jsx-attribute'],
    text: 'Subtitle',
  },
  {
    path: 'apps/sayaka/src/ui/comments/CommentReplyForm.tsx',
    rules: ['jsx-text', 'jsx-attribute'],
    text: 'Honeypot',
  },
  {
    path: 'apps/sayaka/src/ui/friends/FriendApplyForm.tsx',
    rules: ['jsx-text', 'jsx-attribute'],
    text: 'Contact',
  },
  {
    path: 'apps/sayaka/src/ui/friends/FriendApplyForm.tsx',
    rules: ['jsx-text', 'jsx-attribute'],
    text: 'Honeypot',
  },
  { path: 'apps/kobato/src/ui/auth/AdminInstallForm.tsx', rules: ['jsx-text'], text: '&rarr;' },
  { path: 'apps/kobato/src/ui/auth/SetupTokenVerifyForm.tsx', rules: ['jsx-text'], text: 'Setup Token' },
  {
    path: 'apps/kobato/src/ui/settings/comments/CommentsAvatarCard.tsx',
    rules: ['jsx-text'],
    text: 'ms',
  },
  {
    path: 'apps/kobato/src/ui/settings/general/GeneralIdentityCard.tsx',
    rules: ['jsx-attribute'],
    text: 'https://example.com',
  },
  {
    path: 'apps/kobato/src/ui/settings/general/GeneralAuthorCard.tsx',
    rules: ['jsx-attribute'],
    text: 'https://example.com',
  },
  {
    path: 'apps/kobato/src/ui/settings/security/CorsPolicyCard.tsx',
    rules: ['jsx-attribute'],
    text: 'https://example.com',
  },
  {
    path: 'apps/kobato/src/ui/settings/security/CsrfExemptPathsCard.tsx',
    rules: ['jsx-attribute'],
    text: '/webhook/github',
  },
  { path: 'apps/kobato/src/ui/settings/storage/StorageCards.tsx', rules: ['jsx-text'], text: 'S3 ·' },
  { path: 'apps/kobato/src/ui/shell/AdminSearchDialog.tsx', rules: ['jsx-text'], text: 'ESC' },
  { path: 'apps/kobato/src/ui/shell/VersionDialog.tsx', rules: ['jsx-text'], text: 'v' },
  { path: 'apps/kobato/src/ui/shell/VersionDialog.tsx', rules: ['jsx-text'], text: 'GitHub' },
  {
    path: 'apps/kobato/src/ui/analytics/LocationsMap.tsx',
    rules: ['jsx-text'],
    text: 'IP Geolocation by DB-IP',
  },
  { path: 'apps/kobato/src/ui/analytics/PostAnalyticsView.tsx', rules: ['jsx-text'], text: '/posts/' },
  { path: 'apps/kobato/src/ui/categories/CategoryRow.tsx', rules: ['jsx-text'], text: '/cats/' },
  {
    path: 'apps/kobato/src/ui/comments/EditUserDialog.tsx',
    rules: ['jsx-attribute'],
    text: 'https://example.com',
  },
  { path: 'apps/kobato/src/ui/music/MusicDetailView.tsx', rules: ['jsx-text'], text: 'playerId' },
  { path: 'apps/kobato/src/ui/music/MusicDetailView.tsx', rules: ['jsx-text'], text: 'sourceId' },
  {
    path: 'apps/kobato/src/ui/account/MyProfileView.tsx',
    rules: ['jsx-attribute'],
    text: 'https://example.com',
  },
  { path: 'apps/kobato/src/ui/users/UserDetailView.tsx', rules: ['jsx-text'], text: 'Passkey' },
  { path: 'apps/kobato/src/ui/users/UserEditForm.tsx', rules: ['jsx-attribute'], text: 'https://example.com' },
  { path: 'packages/api/src/floor/i18n/inkling-labels.ts', rules: ['hardcoded-locale'] },
  { path: 'packages/inkling/src/labels/load-inkling-labels.ts', rules: ['hardcoded-locale'] },
  { path: 'packages/server/src/render/calendar/locale.ts', rules: ['hardcoded-locale', 'han-literal'] },
  { path: 'apps/kobato/src/ui/design/lib/font-stacks.ts', rules: ['hardcoded-locale'] },
  { path: 'apps/sayaka/src/ui/document/font-stacks.ts', rules: ['hardcoded-locale'] },
  { path: 'packages/inkling/src/plugins/TKPlugin.tsx', rules: ['jsx-text'], text: 'TK' },
  { path: 'packages/inkling/src/plugins/behaviour/emoji-search-index.ts', rules: ['hardcoded-locale'] },
  { path: 'packages/inkling/src/components/ui/EmojiPickerPortal.tsx', rules: ['hardcoded-locale'], text: 'zh' },
  { path: 'packages/server/src/infra/distribution/intl-probe.ts', rules: ['hardcoded-locale', 'han-literal'] },
  { path: 'packages/server/src/infra/config.ts', rules: ['han-literal'] },
  { path: 'packages/inkling/src/host-cards/menu-matches.ts', rules: ['han-literal'] },
  { path: 'packages/document/src/headless/cards/solution.ts', rules: ['han-literal'], text: '解：' },
  {
    path: 'packages/document/src/headless/cards/music-player.ts',
    rules: ['han-literal'],
    text: '🎵 此文章包含音乐播放器，请访问原文收听。',
  },
  { path: 'packages/api/src/floor/settings/presentation.ts', rules: ['han-literal'], text: '尾声礼记' },
  { path: 'packages/api/src/floor/settings/socials.ts', rules: ['han-literal'], text: '微博' },
  { path: 'packages/api/src/floor/settings/socials.ts', rules: ['han-literal'], text: '微信' },
]

function rules(source: string, file = 'fixture.tsx'): string[] {
  return scanSourceForI18nLiterals(source, file).map((violation) => violation.rule)
}

let productionScan: ReturnType<typeof scanI18nLiterals> | null = null
function scanProduction(): ReturnType<typeof scanI18nLiterals> {
  productionScan ??= scanI18nLiterals({
    roots: SCAN_ROOTS.filter((root) => existsSync(root)),
    allowlist: ALLOWLIST,
  })
  return productionScan
}

describe('production sources', () => {
  it('carry no hardcoded UI copy anywhere in the production tree', { timeout: 300_000 }, () => {
    const result = scanProduction()

    expectLivePaths([...SCAN_ROOTS], 'SCAN_ROOTS')

    expect(result.scannedFiles.length).toBeGreaterThan(0)
    expect(result.violations).toEqual([])

    expect(result.allowlisted.length).toBeGreaterThan(0)
    expectLivePaths(
      ALLOWLIST.map(({ path }) => path),
      'the i18n literal ALLOWLIST',
    )
    expect(new Set(result.allowlisted.map((violation) => violation.file))).toEqual(
      new Set(ALLOWLIST.map(({ path }) => path)),
    )
  })

  it('excludes whole-file content libraries before reading or parsing them', () => {
    const { skippedFiles, scannedFiles } = scanProduction()

    expect(skippedFiles).toEqual(['packages/api/src/floor/i18n/fallback-messages.ts'])
    expect(scannedFiles).toContain('packages/server/src/render/calendar/local-quotes.ts')
    expect(scannedFiles).not.toContain('packages/api/src/floor/i18n/fallback-messages.ts')
  })

  it('reaches every file under the roots, including nested catalogs', { timeout: 120_000 }, () => {
    const { scannedFiles } = scanProduction()

    expect(scannedFiles).toContain('packages/api/src/floor/i18n/locales.ts')
    expect(scannedFiles).toContain('packages/api/src/floor/i18n/messages/ui/en-US.ts')
    expect(scannedFiles).toContain('packages/server/src/floor/i18n/messages/server/zh-TW.ts')

    expect(scannedFiles).toEqual(
      expect.arrayContaining([
        'packages/api/src/floor/i18n/messages/ui/en-US.ts',
        'packages/server/src/floor/i18n/messages/server/zh-TW.ts',
        'apps/kobato/src/root.tsx',
        'apps/kobato/src/ui/design/lib/font-stacks.ts',
        'apps/sayaka/src/ui/document/font-stacks.ts',
        'packages/inkling/src/plugins/TKPlugin.tsx',
        'packages/document/src/headless/cards/solution.ts',
        'packages/db/src/sqlite/operations/content/entity-meta.ts',
        'packages/server/src/bootstrap/db-lifecycle.ts',
        'packages/api/src/contracts/primitives.ts',
        'packages/sdk/src/browser/client.ts',
        'packages/api/src/floor/auth/roles.ts',
        'packages/server/src/domains/auth/session-guard.ts',
        'apps/kobato/src/routes/admin/settings/layout.tsx',
      ]),
    )
  })
})

describe('scanner rules', () => {
  it('flags JSX text but not punctuation or numeric badges', () => {
    expect(rules('export function A() { return <div>保存</div> }')).toEqual(['jsx-text'])
    expect(rules('export function A() { return <div>Hello there</div> }')).toEqual(['jsx-text'])
    expect(rules('export function A() { return <div>404</div> }')).toEqual([])
    expect(rules('export function A() { return <div>{label}</div> }')).toEqual([])
  })

  it('flags copy in JSX expression children', () => {
    expect(rules("export function A() { return <div>{'保存'}</div> }")).toEqual(['jsx-text'])
    expect(rules('export function A() { return <div>{`保存 ${name}`}</div> }')).toEqual(['jsx-text'])
    expect(rules("export function A() { return <div>{ok ? '保存' : '取消'}</div> }")).toEqual(['jsx-text', 'jsx-text'])
    expect(rules("export function A() { return <div>{'保存' + name}</div> }")).toEqual(['jsx-text'])
    expect(rules("export function A() { return <div>{name === 'admin' ? label : name}</div> }")).toEqual([])
    expect(rules('export function A() { return <div>{count}</div> }')).toEqual([])
  })

  it('flags copy-bearing JSX attributes, including the expression form', () => {
    expect(rules('export function A() { return <img alt="封面图" /> }')).toEqual(['jsx-attribute'])
    expect(rules('export function A() { return <input placeholder={`请输入`} /> }')).toEqual(['jsx-attribute'])
    expect(rules('export function A() { return <button aria-label="删除" /> }')).toEqual(['jsx-attribute'])

    expect(rules('export function A() { return <img alt="" className="size-4" /> }')).toEqual([])
  })

  it('flags interpolated attribute copy exactly once (no double report)', () => {
    expect(rules('export function A() { return <img alt={`封面 ${title}`} /> }')).toEqual(['jsx-attribute'])
    expect(rules("export function A() { return <div title={ok ? '保存' : '取消'} /> }")).toEqual([
      'jsx-attribute',
      'jsx-attribute',
    ])
    expect(rules('export function A() { return <div title={copy} /> }')).toEqual([])
  })

  it('accepts only message ids as titleMeta() arguments', () => {
    expect(rules("export const meta = () => titleMeta('登录')")).toEqual(['title-meta'])
    expect(rules('export const meta = () => titleMeta(`登录页`)')).toEqual(['title-meta'])
    expect(rules("export const meta = () => titleMeta('meta.title.auth.signin')")).toEqual([])
    expect(rules('export const meta = () => titleMeta(pageTitle)')).toEqual([])
  })

  it('flags toast messages', () => {
    expect(rules("export function A() { toast.error('设置未保存') }")).toEqual(['toast'])
    expect(rules('export function A() { toast.error(`设置未保存：${reason}`) }')).toEqual(['toast'])
    expect(rules('export function A() { toast.success(message) }')).toEqual([])
  })

  it('flags DomainError user-facing messages', () => {
    expect(rules("export function A() { throw new DomainError('BAD_REQUEST', '设置数据无效') }")).toEqual([
      'domain-error',
    ])
    expect(rules("export function A() { throw new DomainError('BAD_REQUEST', `设置数据无效：${detail}`) }")).toEqual([
      'domain-error',
    ])
    expect(rules("export function A() { throw new DomainError('CONFLICT', reason) }")).toEqual([])
    expect(rules("export function A() { throw new DomainError('INTERNAL_SERVER_ERROR', 'row failed') }")).toEqual([
      'domain-error',
    ])
    expect(rules("export function A() { throw new DomainError('INTERNAL_SERVER_ERROR', String(code)) }")).toEqual([])
  })

  it('flags toLocale*() calls without a meaningful locale', () => {
    expect(rules('export const a = (d: Date) => d.toLocaleDateString()')).toEqual(['to-locale'])
    expect(rules('export const a = (d: Date) => d.toLocaleString(undefined, { hour: "2-digit" })')).toEqual([
      'to-locale',
    ])
    expect(rules('export const a = (d: Date) => d.toLocaleString(void 0, options)')).toEqual(['to-locale'])
    expect(rules('export const a = (d: Date) => d.toLocaleString([], options)')).toEqual(['to-locale'])
    expect(rules("export const a = (d: Date) => d.toLocaleDateString('zh-CN')")).toEqual(['hardcoded-locale'])

    expect(rules('export const a = (d: Date) => d.toLocaleDateString(locale)')).toEqual([])
    expect(rules('export const a = (d: Date) => d.toLocaleDateString(locales, options)')).toEqual([])
  })

  it('flags literals that name a supported locale or one of its aliases', () => {
    expect(rules("export const tag = 'zh-CN'", 'fixture.ts')).toEqual(['hardcoded-locale'])
    expect(rules("export const tag = 'zh-Hant-TW'", 'fixture.ts')).toEqual(['hardcoded-locale'])
    expect(rules("export const tag = 'en'", 'fixture.ts')).toEqual(['hardcoded-locale'])
    expect(rules('export const tag = `zh-CN`', 'fixture.ts')).toEqual(['hardcoded-locale'])
    expect(rules("export const path = '/zh-CN/posts'", 'fixture.ts')).toEqual([])
  })

  it('never treats an interpolated locale template as an exact locale literal', () => {
    expect(rules('export const tag = `zh-${region}`', 'fixture.ts')).toEqual([])
    expect(rules('export const tag = `${base}-CN`', 'fixture.ts')).toEqual([])
  })

  it('flags a Han literal outside JSX and leaves JSX-covered Han copy to the copy rules', () => {
    expect(rules("export const label = '保存'", 'fixture.ts')).toEqual(['han-literal'])
    expect(rules('export function A() { return <p>保存</p> }')).toEqual(['jsx-text'])
    expect(rules("export function A() { return <p>{'保存'}</p> }")).toEqual(['jsx-text'])
    expect(rules('export function A() { return <img alt="封面图" /> }')).toEqual(['jsx-attribute'])
  })

  it('reports a stable 1-based line and column', () => {
    const [violation] = scanSourceForI18nLiterals('type A = 1\nexport const tag = "zh-CN"\n', 'fixture.ts')

    expect(violation?.line).toBe(2)
    expect(violation?.column).toBeGreaterThan(1)
  })

  it('reports the exact line and column of every hit', () => {
    const source = [
      'type A = 1',
      '',
      'export const tag = "zh-CN"',
      'export const other = `zh-TW`',
      "'zh-HK'",
      '',
      'export function C() {',
      '  return <p>保存</p>',
      '}',
    ].join('\n')

    expect(scanSourceForI18nLiterals(source, 'fixture.tsx')).toEqual([
      { rule: 'hardcoded-locale', file: 'fixture.tsx', line: 3, column: 20, text: 'zh-CN' },
      { rule: 'hardcoded-locale', file: 'fixture.tsx', line: 4, column: 22, text: 'zh-TW' },
      { rule: 'hardcoded-locale', file: 'fixture.tsx', line: 5, column: 1, text: 'zh-HK' },
      { rule: 'jsx-text', file: 'fixture.tsx', line: 8, column: 13, text: '保存' },
    ])
  })

  it('skips a content store before the parser sees it', () => {
    const invalid = 'this is not valid TypeScript {{{'
    expect(() => scanSourceForI18nLiterals(invalid, 'src/not-a-content-store.ts')).toThrow()
    expect(scanSourceForI18nLiterals(invalid, 'packages/api/src/floor/i18n/fallback-messages.ts')).toEqual([])
  })

  it('stays fast on a large file with thousands of late hits', { timeout: 60_000 }, () => {
    const lineCount = 10_000
    const padding = 'x'.repeat(180)
    const lines = Array.from({ length: lineCount }, (_, index) => `export const v${index} = 'en' // ${padding}`)
    const violations = scanSourceForI18nLiterals(lines.join('\n'), 'fixture.ts')

    expect(violations).toHaveLength(lineCount)
    for (const index of [0, 1, lineCount / 2, lineCount - 1]) {
      expect(violations[index]).toEqual({
        rule: 'hardcoded-locale',
        file: 'fixture.ts',
        line: index + 1,
        column: lines[index].indexOf("'en'") + 1,
        text: 'en',
      })
    }
  })
})

describe('allowlist', () => {
  const violations = scanSourceForI18nLiterals(
    "export const a = 'zh-CN'\nexport const b = 'zh-TW'\nexport function C() { return <p>保存</p> }\n",
    'packages/api/src/floor/i18n/sample.tsx',
  )

  it('exempts only the listed rule for a path', () => {
    const result = applyAllowlist(violations, [
      { path: 'packages/api/src/floor/i18n/sample.tsx', rules: ['hardcoded-locale'] },
    ])

    expect(result.allowlisted).toHaveLength(2)
    expect(result.violations.map((violation) => violation.rule)).toEqual(['jsx-text'])
  })

  it('exempts nothing outside the path prefix', () => {
    const result = applyAllowlist(violations, [{ path: 'apps/kobato/src/ui/other.tsx' }])

    expect(result.allowlisted).toHaveLength(0)
  })

  it('narrows to an exact snippet when one is given', () => {
    const result = applyAllowlist(violations, [
      { path: 'packages/api/src/floor/i18n', rules: ['hardcoded-locale'], text: 'zh-TW' },
    ])

    expect(result.allowlisted.map((violation) => violation.text)).toEqual(['zh-TW'])
    expect(result.violations).toHaveLength(2)
  })
})
