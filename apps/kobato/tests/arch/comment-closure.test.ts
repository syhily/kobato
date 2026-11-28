import { REPO_PACKAGES } from '@tests/arch/workspace-packages'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = process.cwd()
const TABLE_DIR = join(REPO_ROOT, 'tools/tsconfig')
const COMMENT_EDITOR_ENTRY = join(REPO_ROOT, 'sdks/comments/src/CommentBodyEditor.tsx')
const LAZY_WRAPPER = join(REPO_ROOT, 'sdks/comments/src/LazyCommentBodyEditor.tsx')

const ASSET_SPECIFIER = /\.(?:css|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|json|txt|md)(?:\?.*)?$/

const pathTable = (
  JSON.parse(readFileSync(join(TABLE_DIR, 'tsconfig.base.json'), 'utf8')) as {
    compilerOptions: { paths: Record<string, string[]> }
  }
).compilerOptions.paths

const PACKAGE_DIRS: Record<string, string> = Object.fromEntries(REPO_PACKAGES.map((pkg) => [pkg.name, pkg.dir]))

function resolveFile(path: string): string | null {
  for (const candidate of [
    path,
    `${path}.ts`,
    `${path}.tsx`,
    `${path}.mts`,
    join(path, 'index.ts'),
    join(path, 'index.tsx'),
  ]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate
    }
  }
  return null
}

function viaPathTable(specifier: string): string | null {
  if (Object.hasOwn(pathTable, specifier)) {
    for (const target of pathTable[specifier]!) {
      const hit = resolveFile(resolve(TABLE_DIR, target))
      if (hit !== null) {
        return hit
      }
    }
    return null
  }
  let best: { prefix: string; targets: string[]; star: string } | null = null
  for (const [alias, targets] of Object.entries(pathTable)) {
    const star = alias.indexOf('*')
    if (star === -1) {
      continue
    }
    const prefix = alias.slice(0, star)
    const suffix = alias.slice(star + 1)
    if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) {
      continue
    }
    if (best !== null && best.prefix.length >= prefix.length) {
      continue
    }
    best = { prefix, targets, star: specifier.slice(prefix.length, specifier.length - suffix.length) }
  }
  if (best === null) {
    return null
  }
  for (const target of best.targets) {
    const hit = resolveFile(resolve(TABLE_DIR, target.replace('*', best.star)))
    if (hit !== null) {
      return hit
    }
  }
  return null
}

function viaPackageConvention(specifier: string): string | null {
  const scoped = specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]!
  const dir = PACKAGE_DIRS[scoped]
  if (dir === undefined) {
    return null
  }
  const rest = specifier.slice(scoped.length + 1)
  return rest === '' ? resolveFile(join(REPO_ROOT, dir, 'src')) : resolveFile(join(REPO_ROOT, dir, 'src', rest))
}

const ALIAS_PREFIXES = Object.keys(pathTable).map((alias) => alias.replace(/\*$/, ''))

function workspaceLooking(specifier: string): boolean {
  return specifier.startsWith('@kobato/') || ALIAS_PREFIXES.some((prefix) => specifier.startsWith(prefix))
}

function resolveSpecifier(fromFile: string, specifier: string): string | null {
  if (specifier.startsWith('.')) {
    return resolveFile(resolve(dirname(fromFile), specifier))
  }
  return viaPathTable(specifier) ?? viaPackageConvention(specifier)
}

function stripComments(source: string): string {
  return source.replace(/(?:^|(?<=[\s;{}(]))\/\*[\s\S]*?\*\//g, '').replace(/(?:^|(?<=[\s;{}(]))\/\/.*$/gm, '')
}

function typeOnlyClause(clause: string): boolean {
  const trimmed = clause.trim()
  if (/^type\b/.test(trimmed)) {
    return true
  }
  const braced = /^\{([^}]*)\}$/.exec(trimmed)
  if (braced === null) {
    return false
  }
  const bindings = braced[1]!
    .split(',')
    .map((binding) => binding.trim())
    .filter((binding) => binding !== '')
  return bindings.length > 0 && bindings.every((binding) => /^type\s/.test(binding))
}

function staticImportSpecifiers(source: string): string[] {
  const stripped = stripComments(source)
  const specifiers: string[] = []
  for (const match of stripped.matchAll(/(?:^|[\s;}])(?:import|export)\s*([^'"]*?)\s*from\s*['"]([^'"]+)['"]/gm)) {
    if (!typeOnlyClause(match[1]!)) {
      specifiers.push(match[2]!)
    }
  }
  for (const match of stripped.matchAll(/(?:^|[\s;}])import\s*['"]([^'"]+)['"]/gm)) {
    specifiers.push(match[1]!)
  }
  return specifiers.filter((specifier) => !specifier.startsWith('./+types/') && !ASSET_SPECIFIER.test(specifier))
}

interface Closure {
  files: Set<string>
  externals: Set<string>
  unresolved: Set<string>
}

function staticClosure(entry: string): Closure {
  const files = new Set<string>()
  const externals = new Set<string>()
  const unresolved = new Set<string>()
  const queue = [entry]
  while (queue.length > 0) {
    const file = queue.pop()!
    if (files.has(file)) {
      continue
    }
    files.add(file)
    for (const specifier of staticImportSpecifiers(readFileSync(file, 'utf8'))) {
      const resolved = resolveSpecifier(file, specifier)
      if (resolved !== null) {
        if (resolved !== file && !files.has(resolved)) {
          queue.push(resolved)
        }
        continue
      }
      if (specifier.startsWith('.')) {
        unresolved.add(specifier)
      } else if (workspaceLooking(specifier)) {
        unresolved.add(specifier)
      } else {
        externals.add(specifier)
      }
    }
  }
  return { files, externals, unresolved }
}

const ALLOWED_CARD_FILES = new Set([
  'sdks/inkling/src/components/ui/cards/CodeBlockCard.tsx',
  'sdks/inkling/src/components/ui/cards/CodeBlockPlainEditor.tsx',
  'sdks/inkling/src/components/ui/cards/LazyCardEditor.tsx',
])
const BANNED_PLUGIN_BASENAMES =
  /^(?:CardMenuPlugin|CardPickerHostPlugin|PlusCardMenuPlugin|SlashCardMenuPlugin|CardInsertPlugin|EmojiPickerPlugin|EmojiPickerPortal)\.[tj]sx?$/
const COLLAB_RUNTIME_FILE = 'sdks/inkling/src/components/InklingCollaborationPlugin.tsx'
const CODE_BLOCK_NODE_COMPONENT = 'sdks/inkling/src/nodes/CodeBlockNodeComponent.tsx'

function bannedFileReason(rel: string): string | null {
  if (rel.includes('sdks/inkling/src/components/ui/cards/') && !ALLOWED_CARD_FILES.has(rel)) {
    return 'card component other than the code block plain editor'
  }
  const base = rel.split('/').pop()!
  if (BANNED_PLUGIN_BASENAMES.test(base)) {
    return 'card menu/picker or emoji picker module'
  }
  if (rel === COLLAB_RUNTIME_FILE || base === 'InklingCollaborationPlugin.tsx') {
    return 'collab runtime'
  }
  if (
    rel.startsWith('sdks/inkling/src/nodes/') &&
    base.endsWith('NodeComponent.tsx') &&
    rel !== CODE_BLOCK_NODE_COMPONENT
  ) {
    return 'node card component other than the code block card'
  }
  return null
}

const BANNED_EXTERNAL_PACKAGES = new Set([
  '@lexical/react/LexicalCollaborationPlugin',
  '@lexical/yjs',
  'yjs',
  'y-websocket',
  'katex',
  'pintura',
  'react-colorful',
  'fast-average-color',
  'emoji-picker-react',
])
const BANNED_EXTERNAL_PREFIXES = [
  '@codemirror/',
  '@lezer/',
  '@uiw/codemirror',
  '@uiw/react-codemirror',
  '@dnd-kit/',
  '@pqina/',
]

function bannedExternal(specifier: string): boolean {
  return (
    BANNED_EXTERNAL_PACKAGES.has(specifier) || BANNED_EXTERNAL_PREFIXES.some((prefix) => specifier.startsWith(prefix))
  )
}

function closureViolations(closure: Closure): string[] {
  const violations: string[] = []
  for (const file of closure.files) {
    const rel = relative(REPO_ROOT, file).split(sep).join('/')
    const reason = bannedFileReason(rel)
    if (reason !== null) {
      violations.push(`${rel} (${reason})`)
    }
  }
  for (const specifier of closure.externals) {
    if (bannedExternal(specifier)) {
      violations.push(`external '${specifier}'`)
    }
  }
  return violations.sort()
}

describe('comment composer lazy-chunk closure', () => {
  it('pins the lazy chunk entry to the marker-carrying module', () => {
    const wrapper = readFileSync(LAZY_WRAPPER, 'utf8')
    expect(wrapper).toContain(`import('@kobato/comments/CommentBodyEditor')`)
    expect(readFileSync(COMMENT_EDITOR_ENTRY, 'utf8')).toContain('kobato-comment-editor')
  })

  it('keeps the static closure free of cards, card menus, emoji, collab, and heavy editor runtimes', () => {
    const closure = staticClosure(COMMENT_EDITOR_ENTRY)
    expect(closure.files.size, 'the closure walk must reach the real editor graph').toBeGreaterThan(100)
    expect(
      [...closure.unresolved].sort(),
      'every specifier in the closure must resolve through the path table or the package wildcard-export convention',
    ).toEqual([])
    expect(
      closureViolations(closure),
      'the comment composer lazy chunk must stay lean (ADR-0012 §4) — a banned module entered its static closure',
    ).toEqual([])
  })

  it('the allowed Lexical collab-context modules import no collaboration runtime (Lexical upgrade tripwire)', () => {
    const bannedModule = /^(?:yjs(?:\/.*)?|@lexical\/yjs|@lexical\/react\/LexicalCollaborationPlugin)$/
    const require = createRequire(join(REPO_ROOT, 'sdks/comments/package.json'))
    const importSpecifiers = /(?:from|import)\s*['"]([^'"]+)['"]/g
    const files = new Set<string>()
    for (const specifier of [
      '@lexical/react/LexicalCollaborationContext',
      '@lexical/react/LexicalCollaborationContextUtils',
      '@lexical/react/LexicalNestedComposer',
    ]) {
      const entry = require.resolve(specifier)
      files.add(entry)
      for (const twinSuffix of ['.dev.js', '.prod.js']) {
        const twin = entry.replace(/\.(?:dev|prod)\.js$/, twinSuffix)
        if (twin !== entry && existsSync(twin)) {
          files.add(twin)
        }
      }
      for (const match of readFileSync(entry, 'utf8').matchAll(importSpecifiers)) {
        if (match[1]!.startsWith('./')) {
          files.add(join(dirname(entry), match[1]!))
        }
      }
    }
    expect(
      files.size,
      'the walk must reach beyond the resolved entries (dev/prod twins or the stub chunks they switch between)',
    ).toBeGreaterThan(3)
    const seen: string[] = []
    const offenders: string[] = []
    for (const file of files) {
      for (const match of readFileSync(file, 'utf8').matchAll(importSpecifiers)) {
        seen.push(match[1]!)
        if (bannedModule.test(match[1]!)) {
          offenders.push(`${basename(file)} -> ${match[1]}`)
        }
      }
    }
    expect(seen, 'the specifier extractor must see the minified chunk imports').toEqual(
      expect.arrayContaining(['lexical', 'react']),
    )
    expect(offenders).toEqual([])
    expect(bannedModule.test('yjs')).toBe(true)
    expect(bannedModule.test('yjs/protocols/sync')).toBe(true)
    expect(bannedModule.test('@lexical/yjs')).toBe(true)
    expect(bannedModule.test('@lexical/react/LexicalCollaborationPlugin')).toBe(true)
    expect(bannedModule.test('react')).toBe(false)
  })

  it('tripwire: the walker follows static chains to a banned leaf and reports it', () => {
    const fixtureRoot = mkdtempSync(join(tmpdir(), 'comment-closure-'))
    try {
      writeFileSync(join(fixtureRoot, 'entry.ts'), `import { mid } from './mid'\nexport const x = mid\n`)
      writeFileSync(join(fixtureRoot, 'mid.ts'), `export { CardMenuPlugin as mid } from './CardMenuPlugin'\n`)
      writeFileSync(join(fixtureRoot, 'CardMenuPlugin.tsx'), `export function CardMenuPlugin() { return null }\n`)
      const closure = staticClosure(join(fixtureRoot, 'entry.ts'))
      const rel = (file: string) => relative(REPO_ROOT, file).split(sep).join('/')
      const files = [...closure.files].map(rel)
      expect(files.some((file) => file.endsWith('CardMenuPlugin.tsx'))).toBe(true)
      const violations = closureViolations(closure)
      expect(violations.some((violation) => violation.includes('CardMenuPlugin.tsx'))).toBe(true)
    } finally {
      rmSync(fixtureRoot, { recursive: true, force: true })
    }
  })

  it('tripwire: dynamic import() edges are NOT followed, type-only imports neither', () => {
    const fixtureRoot = mkdtempSync(join(tmpdir(), 'comment-closure-'))
    try {
      writeFileSync(
        join(fixtureRoot, 'entry.ts'),
        [
          `import type { T } from './typed'`,
          `export type { U } from './typed'`,
          `const lazy = () => import('./phantom')`,
          `export const x = 1`,
          '',
        ].join('\n'),
      )
      writeFileSync(join(fixtureRoot, 'CardMenuPlugin.tsx'), `export function CardMenuPlugin() { return null }\n`)
      const closure = staticClosure(join(fixtureRoot, 'entry.ts'))
      expect(closure.files.size).toBe(1)
      expect([...closure.unresolved]).toEqual([])
      expect(closureViolations(closure)).toEqual([])
    } finally {
      rmSync(fixtureRoot, { recursive: true, force: true })
    }
  })

  it('tripwire: every banned predicate has a proven positive and the allowed card files stay clean', () => {
    expect(bannedFileReason('sdks/inkling/src/components/ui/cards/ImageCard.tsx')).not.toBeNull()
    expect(bannedFileReason('sdks/inkling/src/components/ui/cards/CodeBlockCard.tsx')).toBeNull()
    expect(bannedFileReason('sdks/inkling/src/components/ui/cards/CodeBlockPlainEditor.tsx')).toBeNull()
    expect(bannedFileReason('sdks/inkling/src/components/ui/cards/LazyCardEditor.tsx')).toBeNull()
    expect(bannedFileReason('sdks/inkling/src/components/ui/EmojiPickerPortal.tsx')).not.toBeNull()
    expect(bannedFileReason('sdks/inkling/src/nodes/ImageNodeComponent.tsx')).not.toBeNull()
    expect(bannedFileReason('sdks/inkling/src/nodes/VideoNodeComponent.tsx')).not.toBeNull()
    expect(bannedFileReason('sdks/inkling/src/nodes/header/HeaderNodeComponent.tsx')).not.toBeNull()
    expect(bannedFileReason('sdks/inkling/src/nodes/CodeBlockNodeComponent.tsx')).toBeNull()
    expect(bannedFileReason('sdks/inkling/src/nodes/CodeBlockNode.ts')).toBeNull()
    for (const base of [
      'CardMenuPlugin.tsx',
      'CardPickerHostPlugin.tsx',
      'PlusCardMenuPlugin.tsx',
      'SlashCardMenuPlugin.tsx',
      'CardInsertPlugin.tsx',
      'EmojiPickerPlugin.tsx',
      'EmojiPickerPortal.tsx',
      'InklingCollaborationPlugin.tsx',
    ]) {
      expect(bannedFileReason(`any/dir/${base}`), base).not.toBeNull()
    }
    for (const specifier of [
      '@lexical/react/LexicalCollaborationPlugin',
      '@lexical/yjs',
      'yjs',
      'y-websocket',
      '@codemirror/view',
      '@lezer/highlight',
      '@uiw/react-codemirror',
      'katex',
      '@dnd-kit/core',
      'pintura',
      '@pqina/pintura',
      'react-colorful',
      'fast-average-color',
      'emoji-picker-react',
    ]) {
      expect(bannedExternal(specifier), specifier).toBe(true)
    }
    for (const allowed of [
      'react',
      'lexical',
      '@lexical/react/LexicalComposer',
      '@lexical/react/LexicalCollaborationContext',
      '@lexical/react/LexicalNestedComposer',
      '@lexical/markdown',
      'zod',
    ]) {
      expect(bannedExternal(allowed), allowed).toBe(false)
    }
  })
})
