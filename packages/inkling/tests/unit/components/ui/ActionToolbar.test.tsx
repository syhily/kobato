import { ActionToolbar } from '@kobato/inkling/components/ui/ActionToolbar'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

describe('ActionToolbar', () => {
  it('does not disable pointer events on the toolbar container', () => {
    const { container } = render(
      <ActionToolbar isVisible>
        <button type="button">child</button>
      </ActionToolbar>,
    )
    expect(container.firstChild).not.toHaveClass('pointer-events-none')
  })

  it('keeps the toolbar above neighbouring cards so popovers opened from it are not occluded', () => {
    const { container } = render(
      <ActionToolbar isVisible>
        <button type="button">child</button>
      </ActionToolbar>,
    )
    expect(container.firstChild).toHaveClass('z-1000')
    expect(container.firstChild).not.toHaveClass('z-20')
  })
})
