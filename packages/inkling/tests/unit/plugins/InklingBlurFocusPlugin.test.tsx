import type { LexicalEditor } from 'lexical'

import { BLUR_COMMAND, FOCUS_COMMAND } from 'lexical'
import { describe, expect, it, vi } from 'vitest'

import { InklingBlurPlugin } from '../../../src/plugins/InklingBlurPlugin'
import { InklingFocusPlugin } from '../../../src/plugins/InklingFocusPlugin'
import { renderInComposer, type ComposerKit } from '../../utils/composer-kit'

describe('InklingBlurPlugin / InklingFocusPlugin', () => {
  it('fires onBlur while mounted and stops after unmount', async () => {
    const onBlur = vi.fn()
    const kit: ComposerKit = await renderInComposer({
      barePlugins: [{ key: 'blur-under-test', render: () => <InklingBlurPlugin onBlur={onBlur} /> }],
    })
    const editor: LexicalEditor = kit.editor

    editor.dispatchCommand(BLUR_COMMAND, new FocusEvent('blur'))
    expect(onBlur).toHaveBeenCalledTimes(1)

    kit.unmount()

    editor.dispatchCommand(BLUR_COMMAND, new FocusEvent('blur'))
    expect(onBlur).toHaveBeenCalledTimes(1)
  })

  it('fires onFocus while mounted and stops after unmount', async () => {
    const onFocus = vi.fn()
    const kit: ComposerKit = await renderInComposer({
      barePlugins: [{ key: 'focus-under-test', render: () => <InklingFocusPlugin onFocus={onFocus} /> }],
    })
    const editor: LexicalEditor = kit.editor

    editor.dispatchCommand(FOCUS_COMMAND, new FocusEvent('focus'))
    expect(onFocus).toHaveBeenCalledTimes(1)

    kit.unmount()

    editor.dispatchCommand(FOCUS_COMMAND, new FocusEvent('focus'))
    expect(onFocus).toHaveBeenCalledTimes(1)
  })
})
