import { readRaw, walkFiles } from '@tests/arch/repo-files'
import { describe, expect, it } from 'vitest'

const SCANNED_ROOTS = [
  'apps/kobato/src/ui/',
  'apps/kobato/src/routes/',
  'packages/inkling/src/hooks/',
  'apps/kobato/src/ui/design/',
  'apps/sayaka/src/ui/comments/',
  'packages/sdk/src/document/',
]
const WATCH_CALL = /\.\s*watch\s*\(/

describe('contract: react-hook-form watch', () => {
  it('no render-time form.watch(...) call sites — use useWatch instead', () => {
    const sources = SCANNED_ROOTS.flatMap((root) => walkFiles(root, { extensions: ['.ts', '.tsx', '.js', '.jsx'] }))
    const offenders = sources.filter((file) => WATCH_CALL.test(readRaw(file)))
    expect(offenders).toEqual([])
  })
})
