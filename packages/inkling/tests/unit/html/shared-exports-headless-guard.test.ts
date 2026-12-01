import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

function importSpecifiers(source: string): string[] {
  const statics = source.matchAll(/(?:^|\s)from\s+['"]([^'"]+)['"]/g)
  const sideEffects = source.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)
  const dynamics = source.matchAll(/import\s*\(\s*['"]([^'"]+)['"]/g)
  return [...statics, ...sideEffects, ...dynamics].map((match) => match[1])
}

describe('jsdom import guard', () => {
  it('shared-exports never imports the headless conversion modules', () => {
    const HEADLESS_MODULES = /headless-(html|dom|editor)/
    const specifiers = importSpecifiers(readFileSync(join('packages', 'inkling', 'src', 'shared-exports.ts'), 'utf8'))
    expect(
      specifiers.filter((specifier) => HEADLESS_MODULES.test(specifier)),
      'shared-exports must not re-export the headless conversion surface',
    ).toEqual([])
  })
})
