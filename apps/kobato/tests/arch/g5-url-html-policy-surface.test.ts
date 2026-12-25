import { REPO_ROOT } from '@kobato/test/repo-root'
import { walkFiles } from '@tests/arch/repo-files'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const POLICY_IMPORT = '@kobato/api/floor/sanitize/url-policy'
const ESCAPE_IMPORT = '@kobato/api/floor/sanitize/escape-html'

const SOURCE_ROOTS = [
  'packages/api/src',
  'packages/document/src',
  'packages/inkling/src',
  'packages/server/src',
  'packages/sdk/src',
  'apps/kobato/src',
  'apps/sayaka/src',
]

function allSourceFiles(roots: readonly string[]): string[] {
  return roots.flatMap((root) => walkFiles(root))
}

describe('G5 single URL and HTML safety policy', () => {
  it('forbids parallel URL-safety or escapeHtml module imports across all source packages', () => {
    const offenders: string[] = []
    for (const file of allSourceFiles(SOURCE_ROOTS)) {
      const source = readFileSync(join(REPO_ROOT, file), 'utf8')
      if (
        source.includes('/is-safe-url') ||
        source.includes('lexical/sanitize-url') ||
        source.includes('base/utils/escape-html')
      ) {
        offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
  })

  it('routes rich-text URI sanitization and card render policy through the shared api floor modules', () => {
    const sanitizer = readFileSync(join(REPO_ROOT, 'packages/document/src/utils/sanitize-html.ts'), 'utf8')
    expect(sanitizer).toContain(POLICY_IMPORT)
    expect(sanitizer).toContain('SAFE_RICH_TEXT_URI_REGEXP')
    expect(sanitizer).not.toContain('ALLOWED_URI_REGEXP: /')

    const renderContext = readFileSync(join(REPO_ROOT, 'packages/document/src/nodes/base/render-context.ts'), 'utf8')
    expect(renderContext).toContain(ESCAPE_IMPORT)
    expect(renderContext).toContain(POLICY_IMPORT)
  })
})
