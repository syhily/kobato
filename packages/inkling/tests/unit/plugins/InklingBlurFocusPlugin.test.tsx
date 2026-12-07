import type { LexicalEditor } from 'lexical'

import { InklingBlurPlugin } from '@kobato/inkling/plugins/InklingBlurPlugin'
import { InklingFocusPlugin } from '@kobato/inkling/plugins/InklingFocusPlugin'
import { renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { BLUR_COMMAND, FOCUS_COMMAND } from 'lexical'
import { describe, expect, it, vi } from 'vitest'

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
