import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname as posixDirname, join as posixJoin, normalize as posixNormalize } from 'node:path/posix'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = process.cwd()
const DOCUMENT_SRC = join(REPO_ROOT, 'packages/document/src')
const HEADLESS_DIR = join(DOCUMENT_SRC, 'headless')
const INTERNAL_PREFIX = '@kobato/document/'
const GENERATE_DECORATOR_NODE = 'nodes/base/generate-decorator-node'

const REACT_EXTERNALS = /^(?:react|react-dom|@lexical\/react)(?:\/.*)?$/
const REACT_FREE_ROOTS = new Set(['headless', 'html', 'markdown', 'nodes', 'transforms', 'utils', 'themes'])

function walk(dir: string, out: string[]): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      walk(full, out)
    } else if (entry.isFile() && /\.(?:ts|tsx)$/.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

function runtimeImportSpecifiers(source: string): string[] {
  let stripped = source
  stripped = stripped.replace(/import\s+type\s[\s\S]{0,800}?from\s+['"][^'"]+['"]/g, '')
  stripped = stripped.replace(/export\s+type\s+\{[^}]*\}\s*from\s+['"][^'"]+['"]/g, '')
  stripped = stripped.replace(/import\s+\{([^}]*)\}\s*from\s+['"][^'"]+['"]/g, (match, body: string) => {
    const allTypeBindings = body
      .split(',')
      .filter((binding) => binding.trim() !== '')
      .every((binding) => /^type[\s,]/.test(binding.trim()))
    return allTypeBindings ? '' : match
  })

  const specifiers: string[] = []
  for (const match of stripped.matchAll(/(?:^|[\s;])from\s+['"]([^'"]+)['"]/g)) {
    specifiers.push(match[1])
  }
  for (const match of stripped.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)) {
    specifiers.push(match[1])
  }
  for (const match of stripped.matchAll(/import\s*\(\s*['"]([^'"]+)['"]/g)) {
    specifiers.push(match[1])
  }
  return specifiers
}

function resolveInternal(specifier: string, fromFile: string): string | null {
  let base: string
  if (specifier.startsWith(INTERNAL_PREFIX)) {
    base = join(DOCUMENT_SRC, specifier.slice(INTERNAL_PREFIX.length))
  } else if (specifier.startsWith('.')) {
    base = posixNormalize(posixJoin(posixDirname(fromFile), specifier))
  } else {
    return null
  }
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate
    }
  }
  return null
}

interface Closure {
  seen: Set<string>
  offenders: string[]
}

function headlessRuntimeClosure(): Closure {
  const seen = new Set<string>()
  const offenders: string[] = []
  const queue = walk(HEADLESS_DIR, [])

  while (queue.length > 0) {
    const file = queue.pop()!
    if (seen.has(file)) {
      continue
    }
    seen.add(file)
    const rel = file.slice(REPO_ROOT.length + 1)
    for (const specifier of runtimeImportSpecifiers(readFileSync(file, 'utf8'))) {
      if (REACT_EXTERNALS.test(specifier)) {
        offenders.push(`${rel}: ${specifier} — headless must stay React-free`)
        continue
      }
      const resolved = resolveInternal(specifier, file)
      if (resolved === null) {
        if (specifier.startsWith(INTERNAL_PREFIX) || specifier.startsWith('.')) {
          offenders.push(`${rel}: ${specifier} — unresolvable internal specifier`)
        }
        continue
      }
      const root = resolved.slice(DOCUMENT_SRC.length + 1).split('/')[0]
      if (!REACT_FREE_ROOTS.has(root)) {
        offenders.push(`${rel}: ${specifier} — the closure entered ${root}/, a React layer`)
      }
      queue.push(resolved)
    }
  }

  return { seen, offenders }
}

describe('headless boundary', () => {
  it('the headless runtime-import closure never reaches React or a React layer', () => {
    const { seen, offenders } = headlessRuntimeClosure()
    expect(seen.size, 'the closure must actually cover the headless tree').toBeGreaterThan(0)
    expect(offenders).toEqual([])
  })

  it('headless reaches nodes at runtime only through generate-decorator-node', () => {
    const nodesEdges = new Set<string>()
    for (const file of walk(HEADLESS_DIR, [])) {
      for (const specifier of runtimeImportSpecifiers(readFileSync(file, 'utf8'))) {
        const resolved = resolveInternal(specifier, file)
        if (resolved !== null && resolved.startsWith(`${join(DOCUMENT_SRC, 'nodes')}/`)) {
          nodesEdges.add(resolved.slice(DOCUMENT_SRC.length + 1).replace(/\.tsx?$/, ''))
        }
      }
    }

    expect([...nodesEdges].sort()).toEqual([GENERATE_DECORATOR_NODE])
  })

  it('headless declares no react import of any kind, not even a type import', () => {
    const offenders: string[] = []
    const anyImportRe =
      /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+|\bexport\s+(?:type\s+)?\{[^}]*\}\s*from\s+)['"]([^'"]+)['"]/g
    for (const file of walk(HEADLESS_DIR, [])) {
      for (const match of readFileSync(file, 'utf8').matchAll(anyImportRe)) {
        if (/^react(?:-dom)?(?:\/.*)?$/.test(match[1])) {
          offenders.push(`${file.slice(REPO_ROOT.length + 1)}: ${match[1]}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
