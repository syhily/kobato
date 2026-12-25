// @vitest-environment happy-dom

import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@kobato/sdk/document/ui/dialog'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { renderWithI18n, wrapWithI18n } from '@tests/utils/i18n-render'
import { renderToHtml, stableHtml } from '@tests/utils/render'
import { describe, expect, it, vi } from 'vitest'

function OpenDialog({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Dialog Title</DialogTitle>
        <DialogDescription>Dialog description.</DialogDescription>
      </DialogContent>
    </Dialog>
  )
}

describe('design/components/dialog — the real Base UI dialog', () => {
  it('keeps an open dialog out of the server markup: the portal is client-only', () => {
    const html = stableHtml(
      renderToHtml(
        <Dialog defaultOpen>
          <DialogTrigger>Open</DialogTrigger>
          <DialogContent>
            <DialogTitle>Dialog Title</DialogTitle>
          </DialogContent>
        </Dialog>,
      ),
    )
    expect(html).toContain('data-slot="dialog-trigger"')
    expect(html).not.toContain('Dialog Title')
  })

  it('portals the open content into the document body, outside the render container', async () => {
    const view = renderWithI18n(<OpenDialog />)
    const dialog = screen.getByRole('dialog')

    expect(dialog).toHaveAttribute('data-slot', 'dialog-content')
    expect(view.container.contains(dialog)).toBe(false)
    expect(document.body.contains(dialog)).toBe(true)
    expect(document.querySelector('[data-slot="dialog-backdrop"]')).not.toBeNull()
  })

  it('wires the title and the description to the dialog for assistive technology', () => {
    renderWithI18n(<OpenDialog />)
    const dialog = screen.getByRole('dialog', { name: 'Dialog Title' })

    expect(document.getElementById(dialog.getAttribute('aria-labelledby') ?? '')?.textContent).toBe('Dialog Title')
    expect(document.getElementById(dialog.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'Dialog description.',
    )
  })

  it('renders a localized close control', () => {
    renderWithI18n(<OpenDialog />)
    expect(screen.getByRole('button', { name: '关闭' })).toHaveAttribute('data-slot', 'dialog-close')

    render(wrapWithI18n(<OpenDialog />, { locale: 'en-US' }))
    expect(screen.getByRole('button', { name: 'Close' })).toHaveAttribute('data-slot', 'dialog-close')
  })

  it('renders no close control when showCloseButton is off', () => {
    renderWithI18n(
      <Dialog open>
        <DialogContent showCloseButton={false}>Bare</DialogContent>
      </Dialog>,
    )
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('applies its role-named variants to the content element', () => {
    renderWithI18n(
      <Dialog open>
        <DialogContent
          size="xl"
          className="h-dvh max-h-dvh w-dvw max-w-dvw gap-0 overflow-hidden rounded-none border-0 p-0 sm:h-auto sm:max-h-[min(900px,92dvh)] sm:rounded-xl sm:border"
        >
          Body
        </DialogContent>
      </Dialog>,
    )
    const dialog = screen.getByRole('dialog')

    expect(dialog.className).toContain('sm:max-w-xl')
    expect(dialog.className).toContain('h-dvh')
    expect(dialog.className).toContain('gap-0')
    expect(dialog.className).toContain('p-0')
  })

  it('moves focus into the open dialog and closes it on Escape', async () => {
    const onOpenChange = vi.fn()
    renderWithI18n(<OpenDialog onOpenChange={onOpenChange} />)
    const dialog = screen.getByRole('dialog')

    await waitFor(() => {
      expect(dialog.contains(document.activeElement)).toBe(true)
    })

    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything())
  })
})
