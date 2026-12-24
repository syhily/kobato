import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const UNIFIED_PRIMITIVES = [
  'badge',
  'card',
  'checkbox',
  'combobox',
  'empty',
  'field',
  'input-group',
  'popover',
  'radio-group',
  'select',
  'separator',
  'table',
  'tooltip-text',
] as const

function walkTs(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = `${dir}/${entry.name}`
    if (entry.isDirectory()) {
      out.push(...walkTs(full))
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      out.push(full)
    }
  }
  return out
}

function findOffendingLocalPrimitiveImports(source: string): string[] {
  return UNIFIED_PRIMITIVES.filter(
    (name) => source.includes(`@/ui/design/components/${name}'`) || source.includes(`@/ui/design/components/${name}"`),
  )
}

describe('M6.1 unified UI primitives ownership', () => {
  it('detects local parallel primitive imports with positive probes', () => {
    const localPrefix = '@/ui/design/components/'
    expect(findOffendingLocalPrimitiveImports(`import { Card } from '${localPrefix}card'`)).toEqual(['card'])
    expect(findOffendingLocalPrimitiveImports(`import { Select } from '${localPrefix}select'`)).toEqual(['select'])
    expect(findOffendingLocalPrimitiveImports("import { Card } from '@kobato/sdk/document/ui/card'")).toEqual([])
  })

  it('apps/kobato never imports unified primitives from the deleted local design/components paths', () => {
    const offenders: string[] = []
    for (const file of walkTs('apps/kobato')) {
      if (file.endsWith('tests/arch/ui-primitives-surface.test.ts')) {
        continue
      }
      const found = findOffendingLocalPrimitiveImports(readFileSync(file, 'utf8'))
      if (found.length > 0) {
        offenders.push(`${file}: ${found.join(', ')}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('every unified primitive exists in sdk/document/ui and is absent from app design/components', () => {
    const present = new Set(readdirSync('packages/sdk/src/document/ui').map((f) => f.replace(/\.(tsx|ts)$/, '')))
    const missing = UNIFIED_PRIMITIVES.filter((name) => !present.has(name))
    expect(missing).toEqual([])

    const local = new Set(
      readdirSync('apps/kobato/src/ui/design/components')
        .filter((f) => f.endsWith('.tsx'))
        .map((f) => f.replace(/\.tsx$/, '')),
    )
    expect(UNIFIED_PRIMITIVES.filter((name) => local.has(name))).toEqual([])
  })
})

describe('M6.2 settings card form and control primitives', () => {
  it('keeps legacy settings control wrapper files deleted and never re-imported', () => {
    const legacyFiles = [
      'apps/kobato/src/ui/settings/shell/SettingsInput.tsx',
      'apps/kobato/src/ui/settings/shell/SettingsSelect.tsx',
      'apps/kobato/src/ui/settings/shell/SettingsSwitch.tsx',
      'apps/kobato/src/ui/settings/shell/SettingsCheckbox.tsx',
      'apps/kobato/src/ui/settings/shell/SettingsCombobox.tsx',
    ]
    for (const f of legacyFiles) {
      expect(readdirSync('apps/kobato/src/ui/settings/shell')).not.toContain(f.split('/').pop())
    }
    const legacyImport = /@\/ui\/settings\/shell\/Settings(?:Input|Select|Switch|Checkbox|Combobox)'/
    const legacyPrefix = '@/ui/settings/shell/'
    expect(legacyImport.test(`import { SettingsInput } from '${legacyPrefix}SettingsInput'`)).toBe(true)
    expect(legacyImport.test("import { SettingsInput } from '@/ui/settings/shell/settings-controls'")).toBe(false)
    for (const file of walkTs('apps/kobato/src')) {
      expect(legacyImport.test(readFileSync(file, 'utf8')), file).toBe(false)
    }
  })

  it('ContentPaginationCard uses native section field names rather than renamed pag* state fields', () => {
    const source = readFileSync('apps/kobato/src/ui/settings/content/ContentPaginationCard.tsx', 'utf8')
    expect(source).toContain("path: 'pagination'")
    expect(source).not.toContain('pagPosts')
    expect(source).not.toContain('toState')
  })
})
