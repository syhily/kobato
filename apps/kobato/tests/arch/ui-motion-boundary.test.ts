import { expectLivePaths, readSource, walkFiles } from '@tests/arch/repo-files'
import { importSpecifiers } from '@tests/arch/repo-imports'
import { describe, expect, it } from 'vitest'

const SOURCE_ROOTS = [
  'apps/kobato/src',
  'apps/sayaka/src',
  'apps/inkling-demo/src',
  'packages/inkling/src',
  'packages/sdk/src',
]

const MOTION_IMPORTERS = [
  'apps/kobato/src/root.tsx',
  'apps/kobato/src/ui/design/components/document-shell/DocumentProviders.tsx',
  'apps/kobato/src/ui/design/lib/motion-elements.ts',
  'apps/sayaka/src/root.tsx',
  'apps/sayaka/src/ui/document/DocumentProviders.tsx',
  'apps/sayaka/src/ui/design/lib/motion-elements.ts',
]

const VIEW_TRANSITION_SEAMS = [
  'apps/kobato/src/ui/design/lib/view-transition.ts',
  'apps/sayaka/src/ui/document/view-transition.ts',
]

describe('UI motion boundaries', () => {
  it('confines motion/react imports to the document providers and eager motion seams', () => {
    const allowed = new Set(MOTION_IMPORTERS)
    const offenders = SOURCE_ROOTS.flatMap((root) => walkFiles(root, { extensions: ['.ts', '.tsx'] }))
      .filter((file) => importSpecifiers(readSource(file)).includes('motion/react'))
      .filter((file) => !allowed.has(file))

    expectLivePaths(MOTION_IMPORTERS, 'the motion importer audit')
    expect(offenders, 'use the surface-owned EagerMotion elements instead of importing motion/react').toEqual([])
  })

  it('confines view transitions to the theme-switch seam in each front-end', () => {
    const allowed = new Set(VIEW_TRANSITION_SEAMS)
    const offenders: string[] = []
    for (const file of SOURCE_ROOTS.flatMap((root) => walkFiles(root, { extensions: ['.ts', '.tsx'] }))) {
      const source = readSource(file)
      if (/\b(?:ViewTransition|addTransitionType)\b/.test(source)) {
        offenders.push(`${file}: React view-transition API`)
      }
      if (/\bstartViewTransition\b/.test(source) && !allowed.has(file)) {
        offenders.push(`${file}: document.startViewTransition`)
      }
    }

    expectLivePaths(VIEW_TRANSITION_SEAMS, 'the view-transition seam audit')
    expect(offenders, 'element and navigation animation use the motion seam, not a view transition').toEqual([])
  })
})
