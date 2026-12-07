import { REPO_ROOT } from '@kobato/test/repo-root'
import { importClosure, resolveImport } from '@tests/arch/workspace-specifier'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

describe('workspace-specifier', () => {
  let root: string | undefined

  const relOf = (file: string): string => relative(REPO_ROOT, file)

  const fixture = (rel: string): string => relOf(join(root!, rel))

  const write = (rel: string, content: string): void => {
    const full = join(root!, rel)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, content)
  }

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'workspace-specifier-closure-'))
    write('value/a.ts', "import { b } from './b'\nexport const a = b\n")
    write('value/b.ts', "export const b = 'b'\n")
    write('typed/c.ts', "import type { d } from './d'\nexport const c = 1\n")
    write('typed/d.ts', 'export const d = 1\n')
    write('cut/e.ts', "import { f } from './f'\nimport { g } from './g'\nexport const e = 1\n")
    write('cut/f.ts', 'export const f = 1\n')
    write('cut/g.ts', 'export const g = 1\n')
    write('commented/h.ts', "// import { i } from './i'\nexport const h = 1\n")
    write('commented/i.ts', 'export const i = 1\n')
    write('kinds/a.ts', "import { b } from './b'\nexport const load = () => import('./c')\n")
    write('kinds/b.ts', "export const b = 'b'\n")
    write('kinds/c.ts', "export const c = 'c'\n")
    write('diamond/a.ts', "import { b } from './b'\nimport { c } from './c'\nexport const a = b + c\n")
    write('diamond/b.ts', "import { d } from './d'\nexport const b = d\n")
    write('diamond/c.ts', "import { d } from './d'\nexport const c = d\n")
    write('diamond/d.ts', 'export const d = 1\n')
  })

  afterAll(() => {
    if (root !== undefined) {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('follows a value import through the default resolver and returns both raw sources', () => {
    const a = fixture('value/a.ts')
    const b = fixture('value/b.ts')
    const closure = importClosure([a], { follow: (occurrence) => occurrence.value })
    expect([...closure.keys()].sort()).toEqual([a, b].sort())
    expect(closure.get(a)).toBe("import { b } from './b'\nexport const a = b\n")
    expect(closure.get(b)).toBe("export const b = 'b'\n")
  })

  it('does not follow a type-only import under a value-only follow', () => {
    const c = fixture('typed/c.ts')
    const closure = importClosure([c], { follow: (occurrence) => occurrence.value })
    expect([...closure.keys()]).toEqual([c])
  })

  it('cuts an edge when resolve returns null for it', () => {
    const e = fixture('cut/e.ts')
    const g = fixture('cut/g.ts')
    const closure = importClosure([e], {
      follow: () => true,
      resolve: (fromFile, specifier) => (specifier === './f' ? null : resolveImport(fromFile, specifier)),
    })
    expect([...closure.keys()].sort()).toEqual([e, g].sort())
  })

  it('does not follow an import that only exists inside a comment', () => {
    const h = fixture('commented/h.ts')
    const closure = importClosure([h], { follow: () => true })
    expect([...closure.keys()]).toEqual([h])
  })

  it('follows only a dynamic import when the follow predicate asks for that kind', () => {
    const a = fixture('kinds/a.ts')
    const c = fixture('kinds/c.ts')
    const closure = importClosure([a], { follow: (occurrence) => occurrence.kind === 'dynamic' })
    expect([...closure.keys()].sort()).toEqual([a, c].sort())
  })

  it('reaches a diamond target exactly once, first discovered first', () => {
    const members = ['a', 'b', 'c', 'd'].map((name) => fixture(`diamond/${name}.ts`))
    const closure = importClosure([members[0]!], { follow: () => true })
    expect([...closure.keys()]).toEqual(members)
    expect([...closure.keys()].filter((file) => file === members[3]!)).toHaveLength(1)
  })
})
