// @vitest-environment happy-dom

import type { InklingHostComposerProps } from '@kobato/inkling/components/InklingHostComposer'

import { kobatoInklingLabelsZhCN } from '@kobato/api/floor/i18n/inkling-labels/zh-CN'
import { emptyLexicalBody } from '@kobato/inkling/tests/utils/lexical'
import { ThemeProvider } from '@kobato/ui/lib/ThemeProvider'
import { renderWithI18n } from '@kobato/ui/tests/utils/i18n-render'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PageBodyEditor } from '@/ui/editor/PageBodyEditor'
import { useKobatoInklingLabels } from '@/ui/shared/use-inkling-labels'

const composerProps: { current: InklingHostComposerProps | null } = { current: null }

vi.mock('@/ui/shared/use-inkling-labels', () => ({
  useKobatoInklingLabels: vi.fn(),
}))

vi.mock('@kobato/inkling/components/InklingEditor', () => ({
  default: () => null,
}))

vi.mock('@kobato/inkling/components/InklingHostComposer', () => ({
  default: vi.fn((props: InklingHostComposerProps) => {
    composerProps.current = props
    return props.children
  }),
}))

function renderPageEditor() {
  renderWithI18n(
    <ThemeProvider>
      <PageBodyEditor initialBody={emptyLexicalBody()} bodyKey="page-1" onBodyChange={() => undefined} />
    </ThemeProvider>,
    {
      locale: 'zh-CN',
    },
  )
}

beforeEach(() => {
  composerProps.current = null
  vi.mocked(useKobatoInklingLabels).mockReturnValue(kobatoInklingLabelsZhCN)
})

describe('PageBodyEditor — root label table', () => {
  it('hands the root-loader label table to InklingHostComposer as labels', () => {
    renderPageEditor()
    expect(useKobatoInklingLabels).toHaveBeenCalledTimes(1)
    expect(composerProps.current?.labels).toBe(kobatoInklingLabelsZhCN)
  })
})
