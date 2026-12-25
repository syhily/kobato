import { REPO_ROOT } from '@kobato/test/repo-root'
import { compile } from '@tailwindcss/node'
import { Scanner } from '@tailwindcss/oxide'
import { readRaw, walkFiles } from '@tests/arch/repo-files'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const SCANNED_EXTENSIONS: readonly string[] = ['.ts', '.tsx']
const nodeRequire = createRequire(resolve(REPO_ROOT, 'apps/kobato/vite.config.ts'))

const ENTRIES = {
  admin: 'apps/kobato/src/styles/admin.css',
  sayaka: 'apps/sayaka/src/styles/public.css',
  demo: 'apps/inkling-demo/src/styles/public.css',
} as const

const SOURCE_ROOTS = [
  'apps/kobato/src',
  'apps/sayaka/src',
  'apps/inkling-demo/src',
  'packages/inkling/src',
  'packages/sdk/src',
] as const

const BRIDGE_SHEETS = {
  admin: ['apps/kobato/src/ui/styles/inkling-editor.css'],
  public: [],
  demo: [],
} as const

const RUNTIME_INJECTED = new Set(['--anchor-width', '--available-height', '--transform-origin'])
const RUNTIME_INJECTED_PREFIXES = ['--shiki-']

async function compileEntry(entryRel: string, sourceOverride?: string) {
  const entry = resolve(REPO_ROOT, entryRel)
  const base = dirname(entry)
  const resolver =
    (cssOnly: boolean) =>
    async (id: string, from: string): Promise<string | false | undefined> => {
      try {
        const resolved = nodeRequire.resolve(id, { paths: [from] })
        return resolved.endsWith('.css') === cssOnly ? resolved : undefined
      } catch {
        return false
      }
    }
  const compiler = await compile(sourceOverride ?? readRaw(entryRel), {
    base,
    onDependency: () => undefined,
    customCssResolver: resolver(true),
    customJsResolver: resolver(false),
  })
  const autoSources =
    compiler.root === 'none' ? [] : compiler.root === null ? [{ base, pattern: '**/*' }] : [compiler.root]
  const scanner = new Scanner({
    sources: [...autoSources, ...compiler.sources].map((source) => Object.assign({ negated: false }, source)),
  })
  return {
    css: compiler.build(scanner.scan()),
    root: compiler.root === null ? 'auto' : typeof compiler.root === 'string' ? compiler.root : 'explicit',
  }
}

function customPropertyDefinitions(text: string): Set<string> {
  const out = new Set<string>()
  for (const match of text.matchAll(/@property\s+(--[a-zA-Z][\w-]*)/g)) {
    out.add(match[1])
  }
  for (const match of text.matchAll(/(--[a-zA-Z][\w-]*)\s*:/g)) {
    out.add(match[1])
  }
  return out
}

function varReferences(text: string): string[] {
  const out: string[] = []
  for (const match of text.matchAll(/var\(\s*(--[a-zA-Z][\w-]*)\s*([),])/g)) {
    if (!match[1].startsWith('--tw-') && match[2] !== ',') {
      out.push(match[1])
    }
  }
  return out
}

function inlineStyleProperties(): Set<string> {
  const out = new Set<string>()
  for (const root of SOURCE_ROOTS) {
    for (const file of walkFiles(root, { extensions: SCANNED_EXTENSIONS })) {
      const source = readRaw(file)
      for (const match of source.matchAll(/['"](--[a-zA-Z][\w-]*)['"]\s*:/g)) {
        out.add(match[1])
      }
      for (const match of source.matchAll(/setProperty\(\s*['"](--[a-zA-Z][\w-]*)['"]/g)) {
        out.add(match[1])
      }
    }
  }
  return out
}

describe('Tailwind compile contract', () => {
  it('compiles every surface into a non-empty stylesheet without auto source scanning', async () => {
    for (const [name, entry] of Object.entries(ENTRIES)) {
      const sheet = await compileEntry(entry)
      expect(sheet.css.length, name).toBeGreaterThan(1000)
      expect(sheet.root, name).toBe('none')
    }
  })

  it('resolves every var() reference each document loads', async () => {
    const [adminSheet, sayakaSheet, demoSheet] = await Promise.all(
      Object.values(ENTRIES).map((entry) => compileEntry(entry)),
    )
    const inlineDefs = inlineStyleProperties()
    const documents: Record<string, string[]> = {
      admin: [adminSheet.css, ...BRIDGE_SHEETS.admin.map(readRaw)],
      sayaka: [sayakaSheet.css, ...BRIDGE_SHEETS.public.map(readRaw)],
      demo: [demoSheet.css],
    }
    for (const [document_, texts] of Object.entries(documents)) {
      const defs = new Set(inlineDefs)
      for (const text of texts) {
        for (const property of customPropertyDefinitions(text)) {
          defs.add(property)
        }
      }
      const missing = new Set<string>()
      for (const text of texts) {
        for (const ref of varReferences(text)) {
          if (defs.has(ref) || RUNTIME_INJECTED.has(ref) || RUNTIME_INJECTED_PREFIXES.some((p) => ref.startsWith(p))) {
            continue
          }
          missing.add(ref)
        }
      }
      expect([...missing].sort(), `${document_} document loads unresolved var() references`).toEqual([])
    }
  })

  it('keeps the base border default after each sheet preflight', async () => {
    const sheetNames = ['admin', 'sayaka', 'demo'] as const
    const sheets = await Promise.all(sheetNames.map((name) => compileEntry(ENTRIES[name])))
    for (const [index, name] of sheetNames.entries()) {
      const css = sheets[index].css
      const borderDefault = /[^{}]*\{[^}]*border-color:\s*var\(--border\)[^}]*\}/.exec(css)
      expect(borderDefault, `${name}: base border default missing from the sheet`).not.toBeNull()
      const last = Math.max(css.lastIndexOf('border:0 solid'), css.lastIndexOf('border: 0 solid'))
      expect(borderDefault!.index > last, `${name}: border default must follow preflight`).toBe(true)
    }
  })

  it('emits every utility that persisted headless card markup uses into the public sheet', async () => {
    const referenceSource = readRaw(ENTRIES.sayaka) + "\n@source '../../../../packages/document/src/headless/cards';\n"
    const [publicSheet, referenceSheet] = await Promise.all([
      compileEntry(ENTRIES.sayaka),
      compileEntry(ENTRIES.sayaka, referenceSource),
    ])
    const selectors = (css: string) =>
      new Set((css.match(/\.((?:[^\s\\{},:.>~+]|\\.)+)/g) ?? []).map((selector) => selector.slice(1)))
    const publicSet = selectors(publicSheet.css)
    const missing = [...selectors(referenceSheet.css)].filter((selector) => !publicSet.has(selector))
    expect(missing, 'a class the server persists into body_html has no rule in the public sheet').toEqual([])
  })
})
