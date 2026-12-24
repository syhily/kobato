import { render, screen } from '@testing-library/react'
import React from 'react'
import { describe, expect, it } from 'vitest'

import InklingComposableEditor from '../../../src/components/InklingComposableEditor'
import InklingComposerBase from '../../../src/components/InklingComposerBase'
import { CARDLESS_CORE_PLUGINS } from '../../../src/plugins/cardless-core-plugins'
import { TEST_COMPOSER_NODES } from '../../utils/composer-nodes'

describe('InklingComposableEditor', () => {
  it('renders an editable surface with the default wrapper classes', () => {
    const { container } = render(
      <InklingComposerBase nodes={TEST_COMPOSER_NODES}>
        <InklingComposableEditor
          corePlugins={CARDLESS_CORE_PLUGINS}
          dataTestId="editor"
          placeholderText="Start writing"
        />
      </InklingComposerBase>,
    )

    const wrapper = screen.getByTestId('editor')
    expect(wrapper).toBeInTheDocument()
    expect(wrapper).toHaveClass('inkling-lexical')
    expect(container.querySelector('[contenteditable]')).toBeInTheDocument()
    expect(screen.getByText('Start writing')).toBeInTheDocument()
  })

  it('marks the editable surface readonly when readOnly is set', () => {
    const { container } = render(
      <InklingComposerBase nodes={TEST_COMPOSER_NODES}>
        <InklingComposableEditor corePlugins={CARDLESS_CORE_PLUGINS} readOnly />
      </InklingComposerBase>,
    )

    expect(container.querySelector('[contenteditable]')).toHaveAttribute('readonly')
  })
})
