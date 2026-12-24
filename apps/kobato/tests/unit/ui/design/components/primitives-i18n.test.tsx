// @vitest-environment happy-dom

import type { ReactElement } from 'react'

import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('sonner', async (importOriginal) => importOriginal<typeof import('sonner')>())

import type { AppLocale } from '@kobato/api/floor/i18n/locales'

import { Dialog, DialogContent, DialogTitle } from '@kobato/sdk/document/ui/dialog'
import { Sheet, SheetContent, SheetTitle } from '@kobato/sdk/document/ui/sheet'
import { Table, TableBody, TableCell, TableRow } from '@kobato/sdk/document/ui/table'
import { renderWithI18n } from '@tests/utils/i18n-render'

import { SidebarProvider, SidebarTrigger } from '@/ui/design/components/sidebar'
import { Toaster } from '@/ui/design/components/sonner'

function render(node: ReactElement, locale: AppLocale) {
  return renderWithI18n(node, { locale })
}

describe('shared primitives — zh-CN', () => {
  it('localizes the table region, dialog close and sheet close', () => {
    render(
      <Table>
        <TableBody>
          <TableRow>
            <TableCell>1</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
      'zh-CN',
    )
    expect(screen.getByRole('region', { name: '数据表格' })).toBeTruthy()
  })

  it('names the dialog and sheet close buttons', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>标题</DialogTitle>
        </DialogContent>
      </Dialog>,
      'zh-CN',
    )
    expect(screen.getByRole('button', { name: '关闭' })).toBeTruthy()
    screen.getByRole('button', { name: '关闭' }).click()

    render(
      <Sheet open>
        <SheetContent>
          <SheetTitle>抽屉</SheetTitle>
        </SheetContent>
      </Sheet>,
      'zh-CN',
    )
    expect(screen.getAllByRole('button', { name: '关闭' }).length).toBeGreaterThan(0)
  })

  it('labels the sidebar trigger', () => {
    render(
      <SidebarProvider>
        <SidebarTrigger />
      </SidebarProvider>,
      'zh-CN',
    )
    expect(screen.getByRole('button', { name: '切换侧边栏' })).toBeTruthy()
  })

  it('labels the toast region', () => {
    render(<Toaster />, 'zh-CN')
    expect(screen.getByLabelText(/^通知/)).toBeTruthy()
  })
})

describe('shared primitives — en-US', () => {
  it('localizes the table region, dialog close and sheet close', () => {
    render(
      <Table>
        <TableBody>
          <TableRow>
            <TableCell>1</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
      'en-US',
    )
    expect(screen.getByRole('region', { name: 'Data table' })).toBeTruthy()
  })

  it('names the dialog and sheet close buttons', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Title</DialogTitle>
        </DialogContent>
      </Dialog>,
      'en-US',
    )
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()

    render(
      <Sheet open>
        <SheetContent>
          <SheetTitle>Drawer</SheetTitle>
        </SheetContent>
      </Sheet>,
      'en-US',
    )
    expect(screen.getAllByRole('button', { name: 'Close' }).length).toBeGreaterThan(0)
  })

  it('labels the sidebar trigger', () => {
    render(
      <SidebarProvider>
        <SidebarTrigger />
      </SidebarProvider>,
      'en-US',
    )
    expect(screen.getByRole('button', { name: 'Toggle sidebar' })).toBeTruthy()
  })

  it('labels the toast region', () => {
    render(<Toaster />, 'en-US')
    expect(screen.getByLabelText(/^Notifications/)).toBeTruthy()
  })
})
