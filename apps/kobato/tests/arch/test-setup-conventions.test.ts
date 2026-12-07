import { readRaw, walkFiles } from '@tests/arch/repo-files'
import { describe, expect, it } from 'vitest'

const BASE_SETUP_DIR = 'tools/test/src/setup'
const BASE_SETUPS = ['node.ts', 'dom.ts', 'snaps.ts'] as const

const SETUP_ENTRY = /(?:^|\/)tests\/(?:utils\/setup\/[^/]+|setup)\.tsx?$/

function collectSetupEntries(root: string): string[] {
  return walkFiles(root, { extensions: ['.ts', '.tsx'] }).filter((file) => SETUP_ENTRY.test(file))
}

describe('test setup ownership', () => {
  it('the product-free Node base restores real timers and stays DOM-free', () => {
    const source = readRaw(`${BASE_SETUP_DIR}/node.ts`)
    expect(source).toMatch(/afterEach\(\(\)\s*=>\s*\{[^}]*vi\.useRealTimers\(\)/)
    expect(source, 'the Node base must not load jest-dom').not.toContain('@testing-library/')
    expect(source, 'the Node base must not mock sonner').not.toContain('sonner')
  })

  it('the DOM setups compose the Node base instead of duplicating it', () => {
    for (const file of ['dom.ts', 'snaps.ts'] as const) {
      const source = readRaw(`${BASE_SETUP_DIR}/${file}`)
      expect(source, `${file} must import the Node base`).toContain("@kobato/test/setup/node'")
    }
    const dom = readRaw(`${BASE_SETUP_DIR}/dom.ts`)
    expect(dom).toContain('@testing-library/jest-dom/vitest')
    expect(dom).toMatch(/afterEach\(\(\)\s*=>\s*\{\s*cleanup\(\)/)
    const snaps = readRaw(`${BASE_SETUP_DIR}/snaps.ts`)
    expect(snaps, 'snapshot trees never mount React, so no cleanup').not.toContain('@testing-library/react')
    expect(snaps).not.toContain('jest-dom')
  })

  it('every product setup wrapper composes exactly one base and never duplicates its cleanup', () => {
    const wrappers = [...collectSetupEntries('apps'), ...collectSetupEntries('packages')].sort()

    expect(wrappers.length).toBeGreaterThan(10)
    for (const file of wrappers) {
      const source = readRaw(file)
      const bases = [...source.matchAll(/@kobato\/test\/setup\/(node|dom|snaps)/g)].map((match) => match[1])
      expect(new Set(bases).size, `${file} must compose exactly one tools/test setup base`).toBe(1)
      expect(source, `${file}: real-timer restore is owned by the base`).not.toContain('vi.useRealTimers')
    }
  })

  it('no setup still references the retired setup names', () => {
    const entries = [...collectSetupEntries('apps'), ...collectSetupEntries('packages')]
    for (const file of [...entries, ...BASE_SETUPS.map((name) => `${BASE_SETUP_DIR}/${name}`)]) {
      const source = readRaw(file)
      expect(source, file).not.toContain('@kobato/test/setup/unit')
      expect(source, file).not.toContain('@kobato/test/setup/it')
    }
  })
})
