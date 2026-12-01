import { DEFAULT_TRANSFORMERS } from '@kobato/document/markdown/transformers'
import { MINIMAL_TRANSFORMERS } from '@kobato/document/markdown/transformers-core'
import MINIMAL_NODES from '@kobato/document/nodes/MinimalNodes'
import InklingComposer from '@kobato/inkling/components/InklingComposer'
import InklingEditor from '@kobato/inkling/components/InklingEditor'
import InklingSurface from '@kobato/inkling/components/InklingSurface'
import { CARDLESS_CORE_PLUGINS } from '@kobato/inkling/plugins/cardless-core-plugins'
import MarkdownShortcutPlugin from '@kobato/inkling/plugins/MarkdownShortcutPlugin'
import { MarkdownShortcutPlugin as LexicalMarkdownShortcutPlugin } from '@lexical/react/LexicalMarkdownShortcutPlugin'
import { render } from '@testing-library/react'
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@lexical/react/LexicalMarkdownShortcutPlugin', () => ({
  MarkdownShortcutPlugin: vi.fn(() => null),
}))

function lastTransformersArg() {
  const calls = vi.mocked(LexicalMarkdownShortcutPlugin).mock.calls
  return calls[calls.length - 1]?.[0]?.transformers
}

describe('MarkdownShortcutPlugin', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('defaults to MINIMAL_TRANSFORMERS', () => {
    MarkdownShortcutPlugin()

    expect(lastTransformersArg()).toEqual(MINIMAL_TRANSFORMERS)
    expect(lastTransformersArg()).not.toEqual(DEFAULT_TRANSFORMERS)
  })

  it('forwards an explicit transformer set untouched', () => {
    MarkdownShortcutPlugin({ transformers: DEFAULT_TRANSFORMERS })

    expect(lastTransformersArg()).toEqual(DEFAULT_TRANSFORMERS)
  })
})

describe('InklingEditor markdown shortcut defaults', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('mounts DEFAULT_TRANSFORMERS on the full-editor surface', () => {
    render(
      <InklingComposer>
        <InklingEditor />
      </InklingComposer>,
    )

    expect(lastTransformersArg()).toEqual(DEFAULT_TRANSFORMERS)
  })

  it('mounts MINIMAL_TRANSFORMERS on a bare InklingSurface', () => {
    render(
      <InklingComposer nodes={MINIMAL_NODES}>
        <InklingSurface corePlugins={CARDLESS_CORE_PLUGINS} />
      </InklingComposer>,
    )

    expect(lastTransformersArg()).toEqual(MINIMAL_TRANSFORMERS)
  })
})
