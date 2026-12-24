import { walkFiles } from '@tests/arch/repo-files'
import { specifiersOf } from '@tests/arch/repo-imports'
import { describe, expect, it } from 'vitest'

const UI_DIR = 'apps/kobato/src/ui'
const UI_PREFIX = '@/ui/'
const STYLES_PREFIX = '@/ui/styles/'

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
  return specifiersOf(file).map((specifier) => ({ file, feature, specifier, target: targetFeatureOf(specifier) }))
})

describe('admin feature graph', () => {
  it('the shared tier stays a hub, not a dependent of features', () => {
    const offenders = scanned
      .filter(({ feature, target }) => feature === 'shared' && target !== null && target !== 'shared')
      .map(({ file, specifier }) => `${file}: ${specifier}`)
    expect(offenders, 'ui/shared may not depend on a feature directory').toEqual([])
  })

  it('the design system stays below admin features', () => {
    const designScanned = walkFiles(`${UI_DIR}/design`, { extensions: ['.ts', '.tsx'] }).flatMap((file) =>
      specifiersOf(file).map((specifier) => ({ file, specifier })),
    )
    const offenders = designScanned
      .filter(({ specifier }) => specifier.startsWith('@/ui/') && !specifier.startsWith('@/ui/design/'))
      .map(({ file, specifier }) => `${file}: ${specifier}`)
    expect(offenders, 'ui/design primitives may not reach feature code').toEqual([])
  })
})
