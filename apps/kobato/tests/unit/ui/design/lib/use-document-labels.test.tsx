// @vitest-environment happy-dom
import type { ReactNode } from 'react'

import { DocumentFactsProvider } from '@kobato/sdk/document/document-facts-context'
import { renderHook } from '@testing-library/react'
import { documentFactsFor } from '@tests/utils/document-facts'
import { describe, expect, it } from 'vitest'

import { useDocumentLabels } from '@/ui/design/lib/use-document-labels'

const LABELS = { 'placeholder.editor': '開始撰寫內容…', 'menu.host.kobato-image.label': '圖片' }

function readLabels(labels: Record<string, string> | undefined) {
  return renderHook(() => useDocumentLabels(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <DocumentFactsProvider value={documentFactsFor(labels === undefined ? {} : { labels })}>
        {children}
      </DocumentFactsProvider>
    ),
  }).result.current
}

describe('lib/useDocumentLabels', () => {
  it('hands the document label payload to shared modules untouched', () => {
    expect(readLabels(LABELS)).toBe(LABELS)
  })

  it('is undefined when the document carries no label payload', () => {
    expect(readLabels(undefined)).toBeUndefined()
  })
})
