import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const stylesDir = path.resolve(__dirname, '../../src/styles')

function extractBlock(css: string, anchor: string): string {
  const anchorIndex = css.indexOf(anchor)
  if (anchorIndex === -1) {
    throw new Error(`anchor not found: ${anchor}`)
  }
  const openIndex = css.indexOf('{', anchorIndex)
  let depth = 0
  for (let index = openIndex; index < css.length; index += 1) {
    if (css[index] === '{') {
      depth += 1
    } else if (css[index] === '}') {
      depth -= 1
      if (depth === 0) {
        return css.slice(openIndex + 1, index)
      }
    }
  }
  throw new Error(`unbalanced braces after anchor: ${anchor}`)
}

function parseCustomProperties(block: string): Map<string, string> {
  const declarations = new Map<string, string>()
  const clean = block.replace(/\/\*[\s\S]*?\*\//g, '')
  for (const match of clean.matchAll(/(--[\w\\.-]+)\s*:\s*([^;]+?)\s*;/g)) {
    declarations.set(match[1].replaceAll('\\.', '.'), match[2].replace(/\s+/g, ' '))
  }
  return declarations
}

describe('Inkling theme token contract', () => {
  const tokensCss = fs.readFileSync(path.join(stylesDir, 'tokens.css'), 'utf8')
  const themeCss = fs.readFileSync(path.join(stylesDir, 'theme.css'), 'utf8')
  const indexCss = fs.readFileSync(path.join(stylesDir, 'index.css'), 'utf8')

  it('defines each token value once under --ik-* and references it from @theme', () => {
    const ikVars = parseCustomProperties(extractBlock(tokensCss, ':root'))
    const themeVars = parseCustomProperties(extractBlock(themeCss, '@theme'))

    expect(themeVars.size).toBeGreaterThan(50)
    for (const [name, value] of themeVars) {
      if (name.startsWith('--breakpoint-')) {
        expect(value).toMatch(/^\d+(?:\.\d+)?(px|rem)$/)
        continue
      }
      const ikName = `--ik-${name.slice(2)}`
      expect(ikVars.get(ikName), `${name} must have a single --ik-* source`).toBeDefined()
      expect(value, `${name} in @theme`).toBe(`var(${ikName})`)
    }
  })

  it('converts Inkling rem tokens to the standard 16px root scale', () => {
    const ikVars = parseCustomProperties(extractBlock(tokensCss, ':root'))
    expect(ikVars.get('--ik-text-sm')).toBeUndefined()
    expect(ikVars.get('--ik-text-ui-sm')).toBe('0.8125rem')
    expect(ikVars.get('--ik-spacing-chrome-icon')).toBe('0.4375rem')
    expect(ikVars.get('--ik-text-body')).toBe('1.0625rem')
  })

  it('is a partial sheet that composes into the host compile rather than compiling Tailwind twice', () => {
    expect(indexCss).not.toContain("@import 'tailwindcss")
    expect(indexCss).not.toContain('@custom-variant dark')
    expect(indexCss).toContain("@import './theme.css';")
    expect(indexCss).toContain("@source '..';")
    const hostTheme = fs.readFileSync(path.resolve(stylesDir, '../../../sdk/src/styles/theme.css'), 'utf8')
    expect(hostTheme).not.toContain('--ik-')
  })
})
