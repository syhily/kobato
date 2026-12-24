import type { ComponentProps, ReactNode } from 'react'

import { createContext, use } from 'react'
import { vi } from 'vitest'

const DialogOpenContext = createContext(false)

vi.mock('@kobato/sdk/document/ui/dialog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@kobato/sdk/document/ui/dialog')>()

  function Dialog({ open, defaultOpen, ...props }: ComponentProps<typeof actual.Dialog>) {
    return (
      <DialogOpenContext value={open ?? defaultOpen ?? false}>
        <actual.Dialog open={open} defaultOpen={defaultOpen} {...props} />
      </DialogOpenContext>
    )
  }

  function DialogContent({ children, className }: { children?: ReactNode; className?: string }) {
    const open = use(DialogOpenContext)
    if (!open) {
      return null
    }
    return (
      <div data-slot="dialog-content" className={className}>
        {children}
      </div>
    )
  }

  return { ...actual, Dialog, DialogContent }
})
