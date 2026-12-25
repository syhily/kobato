// @vitest-environment happy-dom

import type { DateRange } from '@kobato/api/floor/utils/date-range'
import type { ReactElement } from 'react'

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { describe, expect, it, vi } from 'vitest'

import { DateRangePicker } from '@/ui/analytics/DateRangePicker'
import { calendarMachineDay } from '@/ui/design/components/calendar'

const RANGE: DateRange = { startAt: 1_700_000_000, endAt: 1_700_100_000 }

function startOfDaySec(date: Date): number {
  return Math.floor(new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / 1000)
}

function startOfNextDaySec(date: Date): number {
  return Math.floor(new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime() / 1000)
}

function dayButton(date: Date): HTMLElement {
  const machineDay = calendarMachineDay(date)
  const el = document.querySelector<HTMLElement>(`button[data-day="${machineDay}"]`)
  if (!el) {
    throw new Error(`day button not found: ${machineDay}`)
  }
  return el
}

function renderPicker(ui: ReactElement) {
  return render(wrapWithI18n(ui))
}

function pickDays(): { startDay: Date; endDay: Date } {
  const now = new Date()
  const startDay = new Date(now.getFullYear(), now.getMonth(), 1)
  const endDay = now.getDate() >= 2 ? new Date(now.getFullYear(), now.getMonth(), 2) : startDay
  return { startDay, endDay }
}

async function openCustomPicker() {
  fireEvent.click(screen.getByRole('button', { name: /自定义|–/ }))
  await waitFor(() => {
    expect(document.querySelector('[data-day]')).toBeTruthy()
  })
}

describe('DateRangePicker custom range', () => {
  it('commits only after the second click completes the range', async () => {
    const onSelectRange = vi.fn()
    renderPicker(
      <DateRangePicker preset="last-7d" range={RANGE} onSelect={() => undefined} onSelectRange={onSelectRange} />,
    )
    await openCustomPicker()

    const { startDay, endDay } = pickDays()
    fireEvent.click(dayButton(startDay))
    expect(onSelectRange).not.toHaveBeenCalled()

    fireEvent.click(dayButton(endDay))
    expect(onSelectRange).toHaveBeenCalledTimes(1)
    expect(onSelectRange).toHaveBeenCalledWith({
      startAt: startOfDaySec(startDay),
      endAt: startOfNextDaySec(endDay),
    })
  })

  it('restarting from an active custom range also needs two clicks', async () => {
    const onSelectRange = vi.fn()
    renderPicker(
      <DateRangePicker preset={null} range={RANGE} onSelect={() => undefined} onSelectRange={onSelectRange} />,
    )
    await openCustomPicker()

    const { startDay, endDay } = pickDays()
    fireEvent.click(dayButton(startDay))
    expect(onSelectRange).not.toHaveBeenCalled()

    fireEvent.click(dayButton(endDay))
    expect(onSelectRange).toHaveBeenCalledTimes(1)
  })

  it('a discarded partial range does not leak into the next open', async () => {
    const onSelectRange = vi.fn()
    renderPicker(
      <DateRangePicker preset="last-7d" range={RANGE} onSelect={() => undefined} onSelectRange={onSelectRange} />,
    )
    await openCustomPicker()

    const { startDay, endDay } = pickDays()
    fireEvent.click(dayButton(startDay))
    expect(onSelectRange).not.toHaveBeenCalled()

    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => {
      expect(document.querySelector('[data-day]')).toBeNull()
    })
    await openCustomPicker()

    fireEvent.click(dayButton(startDay))
    expect(onSelectRange).not.toHaveBeenCalled()
    fireEvent.click(dayButton(endDay))
    expect(onSelectRange).toHaveBeenCalledTimes(1)
  })
})

describe('DateRangePicker preset copy', () => {
  it('renders the zh-CN preset chips and the range aria label', () => {
    renderPicker(
      <DateRangePicker preset="last-7d" range={RANGE} onSelect={() => undefined} onSelectRange={() => undefined} />,
    )
    expect(screen.getByLabelText('时间范围')).toBeTruthy()
    for (const label of ['最近 1 小时', '今天', '昨天', '最近 7 天', '最近 30 天', '最近 90 天', '最近 365 天']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy()
    }
  })

  it('marks only the selected preset and custom range as pressed and visually active', () => {
    renderPicker(
      <DateRangePicker preset="last-7d" range={RANGE} onSelect={() => undefined} onSelectRange={() => undefined} />,
    )
    expect(screen.getByRole('button', { name: '最近 7 天' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: '最近 7 天' }).className).toContain('bg-primary')
    expect(screen.getByRole('button', { name: '今天' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: '今天' }).className).toContain('border-input')
    expect(screen.getByRole('button', { name: '自定义' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: '自定义' }).className).toContain('border-input')
  })

  it('renders the en-US preset chips and the range aria label', () => {
    render(
      wrapWithI18n(
        <DateRangePicker preset="last-7d" range={RANGE} onSelect={() => undefined} onSelectRange={() => undefined} />,
        {
          locale: 'en-US',
        },
      ),
    )
    expect(screen.getByLabelText('Date range')).toBeTruthy()
    for (const label of [
      'Last hour',
      'Today',
      'Yesterday',
      'Last 7 days',
      'Last 30 days',
      'Last 90 days',
      'Last 365 days',
    ]) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy()
    }
  })
})
