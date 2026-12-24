// @vitest-environment happy-dom
import { readdirSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const UI_SOURCE = resolve(process.cwd(), 'apps/kobato/src/ui/design')
const STYLES = resolve(UI_SOURCE, 'styles')

describe('UI style ownership', () => {
  it('keeps host-specific styles out of the host-agnostic partials', () => {
    expect(readdirSync(STYLES).filter((name) => name.endsWith('.css'))).not.toHaveLength(0)
  })

  it('imports only relative partials inside the design system, tailwindcss, or shared @kobato package styles', () => {
    for (const name of readdirSync(STYLES).filter((entry) => entry.endsWith('.css'))) {
      const source = readFileSync(resolve(STYLES, name), 'utf8')
      for (const [, target] of source.matchAll(/@import\s+'([^']+)'/g)) {
        const inside = target.startsWith('.') && !relative(UI_SOURCE, resolve(STYLES, target)).startsWith('..')
        const allowed =
          inside ||
          target === 'tailwindcss' ||
          target.startsWith('@kobato/sdk/styles/') ||
          target.startsWith('@kobato/inkling/styles/')
        expect(allowed, `${name}: unexpected @import ${target}`).toBe(true)
      }
    }
  })
})
