// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const STYLES = resolve(process.cwd(), 'apps/kobato/src/ui/design/styles')
const SHARED_VARIANT = resolve(process.cwd(), 'packages/sdk/src/styles/dark-variant.css')

const read = (name: string) => readFileSync(resolve(STYLES, name), 'utf8')

describe('dark variant contract', () => {
  it('single-sources the hybrid variant in dark-variant.css', () => {
    const partial = readFileSync(SHARED_VARIANT, 'utf8')
    expect(partial).toContain('@custom-variant dark')
    expect(partial).toContain('&:where(.dark, .dark *)')
    expect(partial).toContain('@media (prefers-color-scheme: dark)')
    expect(partial).toContain('&:where(:root:not(.light, .dark), :root:not(.light, .dark) *)')
  })

  it('keeps exactly one @custom-variant dark definition across the style entries', () => {
    for (const name of ['tailwind.css', 'typeset.css']) {
      expect(read(name)).not.toContain('@custom-variant dark')
    }
  })

  it('the token partial registers the variant before its utility compile', () => {
    for (const name of ['tailwind.css']) {
      const css = read(name)
      expect(css).toContain("@import '@kobato/sdk/styles/dark-variant.css';")
      const variantAt = css.indexOf("@import '@kobato/sdk/styles/dark-variant.css';")
      const inklingAt = css.indexOf('@kobato/inkling/styles/index.css')
      if (inklingAt !== -1) {
        expect(variantAt, `${name}: dark-variant import must precede the inkling sheet`).toBeLessThan(inklingAt)
      }
    }
  })

  it('the variant import is never wrapped in a cascade layer', () => {
    for (const name of ['tailwind.css', 'typeset.css']) {
      expect(read(name)).not.toMatch(/@import\s+'\.\/dark-variant\.css'\s+layer\(/)
    }
  })
})
