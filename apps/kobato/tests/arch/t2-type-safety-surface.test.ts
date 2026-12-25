import { identifierNameOf, isAstNode, parseAst, walkAst } from '@tests/arch/ast-walk'
import { readStrippedSource, walkFiles } from '@tests/arch/repo-files'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const TYPE_SAFETY_ERROR_RULES = [
  'typescript/no-unsafe-type-assertion',
  'typescript/no-unnecessary-type-assertion',
  'typescript/no-unsafe-assignment',
  'typescript/no-unsafe-argument',
  'typescript/no-unsafe-call',
  'typescript/no-unsafe-member-access',
  'typescript/no-unsafe-return',
  'typescript/no-explicit-any',
  'typescript/ban-ts-comment',
] as const

const SELF_FILE = 'apps/kobato/tests/arch/t2-type-safety-surface.test.ts'

function productionFiles(): string[] {
  const roots = [
    'packages/api/src',
    'packages/db/src',
    'packages/document/src',
    'packages/inkling/src',
    'packages/sdk/src',
    'packages/server/src',
    'packages/warmup/src',
    'apps/kobato/src',
    'apps/sayaka/src',
    'apps/inkling-demo/src',
    'tools/pack/src',
    'tools/test/src',
  ]
  return roots
    .flatMap((dir) => walkFiles(dir, { extensions: ['.ts', '.tsx', '.mts', '.mjs'], missing: 'skip' }))
    .filter((file) => !file.endsWith('.d.ts'))
}

function allSourceFiles(): string[] {
  return ['packages', 'apps', 'tools'].flatMap((dir) =>
    walkFiles(dir, { extensions: ['.ts', '.tsx', '.mts', '.mjs'], missing: 'skip' }).filter(
      (file) =>
        file !== SELF_FILE &&
        !file.includes('/node_modules/') &&
        !file.includes('/.react-router/') &&
        !file.includes('/dist/'),
    ),
  )
}

function findBareAssertions(file: string, source: string): string[] {
  const hits: string[] = []
  const ast = parseAst(file, source)
  walkAst(ast, undefined, {
    enter: (node) => {
      if (node.type !== 'TSAsExpression') {
        return
      }
      const typeNode = node.typeAnnotation
      if (!isAstNode(typeNode)) {
        return
      }
      if (typeNode.type === 'TSTypeReference' && isAstNode(typeNode.typeName)) {
        if (identifierNameOf(typeNode.typeName) === 'const') {
          return
        }
      }
      const line = source.slice(0, node.start).split('\n').length
      hits.push(`${line}: ${source.slice(node.start, node.end).replace(/\s+/g, ' ').slice(0, 80)}`)
    },
  })
  return hits
}

const BANNED_DOUBLE_AS = /\bas\s+unknown\s+as\b/
const BANNED_NEVER_AS = /\bas\s+never\b/
const BANNED_ANY_AS = /\bas\s+any\b/
const BANNED_TS_COMMENT = /@ts-(?:ignore|expect-error)/
const BANNED_UNSAFE_DISABLE = /oxlint-disable[^\n]*no-unsafe/
const BANNED_HELPER = /\bunsafeCast\b|floor\/utils\/unsafe-cast/

describe('T2 type-safety lint rules and production assertion surface', () => {
  it('declares all 9 type-safety rules explicitly as error in oxlint.config.ts', () => {
    const config = readFileSync('oxlint.config.ts', 'utf8')
    const missing = TYPE_SAFETY_ERROR_RULES.filter((rule) => !config.includes(`'${rule}': 'error'`))
    expect(missing).toEqual([])
  })

  it('keeps production sources free of double/never/any assertions, ts comments, unsafe disables, and retired unsafeCast', () => {
    const offenders: string[] = []
    for (const file of productionFiles()) {
      const raw = readFileSync(file, 'utf8')
      const stripped = readStrippedSource(file).source
      if (BANNED_DOUBLE_AS.test(stripped)) {
        offenders.push(`${file}: as unknown as`)
      }
      if (BANNED_NEVER_AS.test(stripped)) {
        offenders.push(`${file}: as never`)
      }
      if (BANNED_ANY_AS.test(stripped)) {
        offenders.push(`${file}: as any`)
      }
      if (BANNED_TS_COMMENT.test(raw)) {
        offenders.push(`${file}: @ts-ignore/@ts-expect-error`)
      }
      if (BANNED_UNSAFE_DISABLE.test(raw)) {
        offenders.push(`${file}: banned oxlint-disable`)
      }
      if (BANNED_HELPER.test(stripped)) {
        offenders.push(`${file}: retired unsafeCast`)
      }
    }
    expect(offenders).toEqual([])
  })

  it(
    'keeps bare `as Foo` assertions in production at 0 files (whitelist is empty, cap 15)',
    { timeout: 30_000 },
    () => {
      const BARE_AS_WHITELIST: readonly string[] = []
      expect(BARE_AS_WHITELIST.length).toBeLessThanOrEqual(15)

      const offenders: string[] = []
      for (const file of productionFiles()) {
        if (BARE_AS_WHITELIST.includes(file)) {
          continue
        }
        const hits = findBareAssertions(file, readFileSync(file, 'utf8'))
        for (const hit of hits) {
          offenders.push(`${file}:${hit}`)
        }
      }
      expect(offenders).toEqual([])
    },
  )

  it('keeps no-unsafe-* oxlint-disable comments out of the entire repository including tests and scripts', () => {
    const offenders = allSourceFiles().filter((file) => BANNED_UNSAFE_DISABLE.test(readFileSync(file, 'utf8')))
    expect(offenders).toEqual([])
  })

  it('positive probes: detectors flag banned patterns and accept clean narrowWith / as const', () => {
    expect(BANNED_DOUBLE_AS.test('const x = value as unknown as Foo')).toBe(true)
    expect(BANNED_NEVER_AS.test('const x = value as never')).toBe(true)
    expect(BANNED_ANY_AS.test('const x = value as any')).toBe(true)
    expect(BANNED_UNSAFE_DISABLE.test('// oxlint-disable-next-line typescript/no-unsafe-type-assertion')).toBe(true)
    expect(BANNED_HELPER.test('const x = unsafeCast<Foo>(raw)')).toBe(true)
    expect(BANNED_DOUBLE_AS.test('const x = { a: 1 } as const')).toBe(false)
    expect(findBareAssertions('probe.ts', 'const y = { a: 1 } as const')).toEqual([])
    expect(findBareAssertions('probe.ts', 'export const x = parse(raw) as Foo').length).toBe(1)
  })
})
