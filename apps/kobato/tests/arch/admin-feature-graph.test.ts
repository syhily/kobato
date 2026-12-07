import { REPO_ROOT } from '@kobato/test/repo-root'
import { readSource, walkFiles } from '@tests/arch/repo-files'
import { diffAuditedEdges } from '@tests/arch/repo-graph'
import { importSpecifiers } from '@tests/arch/repo-imports'
import { readdirSync } from 'node:fs'
import { join } from 'node:path/posix'
import { describe, expect, it } from 'vitest'

const UI_DIR = 'apps/kobato/src/ui'
const ADMIN_UI = join(REPO_ROOT, UI_DIR)
const UI_PREFIX = '@/ui/'
const STYLES_PREFIX = '@/ui/styles/'

const ALLOWED_FEATURE_IMPORTS: Record<string, readonly string[]> = {
  account: ['auth', 'comments', 'sessions'],
  analytics: [],
  audit: [],
  auth: ['shared'],
  branding: [],
  categories: [],
  comments: ['users'],
  dashboard: ['analytics'],
  editor: ['music', 'shared', 'styles/inkling-editor.css'],
  'editor-meta': ['editor', 'editor-shell'],
  'editor-shell': ['editor', 'editor-meta', 'shell'],
  fonts: [],
  friends: [],
  images: [],
  jobs: [],
  music: [],
  pages: ['editor-meta', 'editor-shell'],
  posts: ['editor-meta', 'editor-shell'],
  sessions: [],
  settings: ['shared'],
  shared: [],
  shell: ['music'],
  tags: [],
  users: [],
  webmentions: [],
}

function targetFeatureOf(specifier: string): string | null {
  if (specifier.startsWith(STYLES_PREFIX)) {
    return specifier.slice('@/ui/'.length)
  }
  if (specifier.startsWith(UI_PREFIX)) {
    const target = specifier.slice(UI_PREFIX.length).split('/')[0]
    return target === 'design' ? null : target
  }
  return null
}

const scanned = walkFiles(UI_DIR, { extensions: ['.ts', '.tsx'] }).flatMap((file) => {
  const feature = file.slice(UI_DIR.length + 1).split('/')[0]
  return importSpecifiers(readSource(file)).map((specifier) => ({
    file,
    feature,
    specifier,
    target: targetFeatureOf(specifier),
  }))
})

describe('admin feature graph', () => {
  it('every ui feature folder carries an allowlist line', () => {
    const folders = readdirSync(ADMIN_UI, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== 'styles' && entry.name !== 'design')
      .map((entry) => entry.name)
      .sort()
    expect(
      folders,
      'a new feature folder needs an ALLOWED_FEATURE_IMPORTS row before it may import siblings (styles/ is the ui style adapter directory and design/ the design system, not features)',
    ).toEqual(Object.keys(ALLOWED_FEATURE_IMPORTS).sort())
  })

  it('cross-feature edges equal the audited allowlist exactly', () => {
    const edgeKey = (from: string, to: string): string => `${from} -> ${to}`
    const actual = new Map<string, string[]>()
    for (const { file, feature, specifier, target } of scanned) {
      if (target === null || target === feature) {
        continue
      }
      const key = edgeKey(feature, target)
      const sites = actual.get(key) ?? []
      sites.push(`${file}: ${specifier}`)
      actual.set(key, sites)
    }

    const { unexpected, stale } = diffAuditedEdges(actual, ALLOWED_FEATURE_IMPORTS, edgeKey)
    expect(
      unexpected.flatMap(({ key, sites }) => sites.map((site) => `${site} — ui/${key} is not allowlisted`)),
      'a new intra-admin feature seam needs an audited allowlist row',
    ).toEqual([])
    expect(
      stale.map(({ from, to }) => `ui/${from} -> ${to}: allowlisted but no import site exists`),
      'drop the stale allowlist row',
    ).toEqual([])
  })

  it('the shared tier stays a hub, not a dependent of features', () => {
    const offenders = scanned
      .filter(({ feature, target }) => feature === 'shared' && target !== null && target !== 'shared')
      .map(({ file, specifier }) => `${file}: ${specifier}`)
    expect(offenders, 'ui/shared may not depend on a feature directory').toEqual([])
  })

  it('feature roots hold only directories', () => {
    const strays = readdirSync(ADMIN_UI, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.(ts|tsx)$/.test(entry.name))
      .map((entry) => entry.name)
    expect(strays, 'a module at the ui root belongs inside a feature folder').toEqual([])
  })
})
