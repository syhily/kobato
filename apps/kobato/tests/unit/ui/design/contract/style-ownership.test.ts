// @vitest-environment happy-dom
import { readdirSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const UI_SOURCE = resolve(process.cwd(), 'apps/kobato/src/ui/design')
const STYLES = resolve(UI_SOURCE, 'styles')

describe('UI style ownership', () => {
  it('contains only host-agnostic design-system partials', () => {
    expect(
      readdirSync(STYLES)
        .filter((name) => name.endsWith('.css'))
        .sort(),
    ).toEqual(['base-defaults.css', 'dark-variant.css', 'tailwind.css', 'typeset.css'])
  })

  it('scans and imports nothing outside the design system', () => {
    let statements = 0
    for (const name of readdirSync(STYLES).filter((entry) => entry.endsWith('.css'))) {
      const source = readFileSync(resolve(STYLES, name), 'utf8')
      for (const [, directive, target] of source.matchAll(/(@(?:source|import))\s+'([^']+)'/g)) {
        statements += 1
        const inside = target.startsWith('.') && !relative(UI_SOURCE, resolve(STYLES, target)).startsWith('..')
        const escapes = target !== 'tailwindcss' && !inside
        expect(escapes, `${name}: ${directive} ${target} leaves apps/kobato/src/ui/design`).toBe(false)
      }
    }
    expect(statements).toBeGreaterThan(0)
  })
})
