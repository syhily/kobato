// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8')
const ENTRIES = [
  'apps/kobato/src/styles/admin.css',
  'apps/sayaka/src/styles/public.css',
  'apps/inkling-demo/src/styles/public.css',
]

describe('dark variant contract', () => {
  it('keeps the hybrid class + media dark variant in the shared theme sheet only', () => {
    const theme = read('packages/sdk/src/styles/theme.css')
    expect(theme).toContain('@custom-variant dark')
    expect(theme).toContain('&:where(.dark, .dark *)')
    expect(theme).toContain('@media (prefers-color-scheme: dark)')
    for (const entry of ENTRIES) {
      expect(read(entry), entry).not.toContain('@custom-variant dark')
    }
    expect(read('packages/sdk/src/styles/typeset.css')).not.toContain('@custom-variant dark')
  })
})
