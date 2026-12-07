import { REPO_ROOT } from '@kobato/test/repo-root'
import { INSTRUCTION_WALK_IGNORE_DIRS, pathExists, walkFiles } from '@tests/arch/repo-files'
import { statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const ROOT_INSTRUCTIONS = 'AGENTS.md'
const ROOT_BYTE_CAP = 1600
const REMOVED_TEXT = ['CONTEXT.md', 'skills-lock.json', 'docs', '.agents/skills']

describe('agent-facing text budget', () => {
  it('keeps one concise root instruction file', () => {
    expect(pathExists(ROOT_INSTRUCTIONS)).toBe(true)
    expect(statSync(`${REPO_ROOT}/${ROOT_INSTRUCTIONS}`).size).toBeLessThanOrEqual(ROOT_BYTE_CAP)
    const nested = ['apps', 'packages', 'tools'].flatMap((root) =>
      walkFiles(root, { extensions: null, ignore: INSTRUCTION_WALK_IGNORE_DIRS }).filter((file) =>
        file.endsWith('/AGENTS.md'),
      ),
    )
    expect(nested, 'add executable enforcement or a concise root rule instead of scoped prose').toEqual([])
  })

  it('does not revive pruned skills or reference prose without changing this deliberate budget', () => {
    expect(REMOVED_TEXT.filter((path) => pathExists(path))).toEqual([])
  })
})
