import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { fireEvent, render, screen } from '@testing-library/react'
import React from 'react'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { ColorIndicator, ColorPicker } from '../../../../src/components/ui/ColorPicker'

const ink_hooks_useClickOutside = await import('../../../../src/hooks/useClickOutside')
vi.spyOn(ink_hooks_useClickOutside, 'useClickOutside').mockImplementation(
  unsafeCast<typeof ink_hooks_useClickOutside.useClickOutside>(vi.fn()),
)

afterAll(() => {
  vi.restoreAllMocks()
})

describe('ColorPicker', () => {
  const onChange = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders color picker and input', () => {
    render(<ColorPicker value="#ff0000" onChange={onChange} />)

    expect(document.querySelector('.react-colorful')).toBeInTheDocument()
    expect(screen.getByLabelText('Color value')).toBeInTheDocument()
  })

  it('calls onChange when hex input changes', () => {
    render(<ColorPicker value="#ff0000" onChange={onChange} />)

    const input = screen.getByLabelText('Color value') as HTMLInputElement
    fireEvent.change(input, { target: { value: '00ff00' } })

    expect(onChange).toHaveBeenCalledWith('#00ff00')
  })

  it('renders eyedropper button when enabled and EyeDropper is available', async () => {
    const eyeDropperMock = vi.fn().mockResolvedValue({ sRGBHex: '#123456' })
    unsafeCast<{ EyeDropper: new () => { open: typeof eyeDropperMock } }>(window).EyeDropper = class {
      open = eyeDropperMock
    }

    render(<ColorPicker value="#ff0000" eyedropper={true} onChange={onChange} />)

    const button = document.querySelector('button[type="button"]')
    expect(button).toBeInTheDocument()

    fireEvent.click(button!)
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith('#123456'))
  })

  it('handles EyeDropper cancellation gracefully', async () => {
    const eyeDropperMock = vi.fn().mockRejectedValue(new Error('canceled'))
    unsafeCast<{ EyeDropper: new () => { open: typeof eyeDropperMock } }>(window).EyeDropper = class {
      open = eyeDropperMock
    }

    render(<ColorPicker value="#ff0000" eyedropper={true} onChange={onChange} />)

    const button = document.querySelector('button[type="button"]')
    fireEvent.click(button!)

    await vi.waitFor(() => expect(eyeDropperMock).toHaveBeenCalled())
    expect(onChange).not.toHaveBeenCalled()
  })

  it('renders transparent option', () => {
    render(<ColorPicker value="#ff0000" hasTransparentOption={true} onChange={onChange} />)

    expect(screen.getByText('Clear')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Clear'))
    expect(onChange).toHaveBeenCalledWith('transparent')
  })

  it('focuses hex input on mount', () => {
    render(<ColorPicker value="#ff0000" onChange={onChange} />)

    const input = screen.getByLabelText('Color value')
    expect(document.activeElement).toBe(input)
  })

  it('does not render eyedropper button when EyeDropper is unavailable', () => {
    unsafeCast<{ EyeDropper?: unknown }>(window).EyeDropper = undefined

    render(<ColorPicker value="#ff0000" eyedropper={true} onChange={onChange} />)

    const button = document.querySelector('button[type="button"]')
    expect(button).not.toBeInTheDocument()
  })

  it('handles accent color value', () => {
    render(<ColorPicker value="accent" onChange={onChange} />)
    expect(document.querySelector('.react-colorful')).toBeInTheDocument()
  })

  it('handles transparent color value', () => {
    render(<ColorPicker value="transparent" onChange={onChange} />)
    expect(document.querySelector('.react-colorful')).toBeInTheDocument()
  })

  it('focuses the hex input on mouse down and removes the document gesture listener on mouse up', () => {
    render(<ColorPicker value="#ff0000" onChange={onChange} />)

    const input = screen.getByLabelText('Color value') as HTMLInputElement
    input.blur()

    const addListenerSpy = vi.spyOn(document, 'addEventListener')
    const removeListenerSpy = vi.spyOn(document, 'removeEventListener')

    const picker = document.querySelector<HTMLElement>('.react-colorful')!
    fireEvent.mouseDown(picker)

    expect(document.activeElement).toBe(input)
    expect(addListenerSpy).toHaveBeenCalledWith('mouseup', expect.any(Function))
    expect(addListenerSpy).toHaveBeenCalledWith('touchend', expect.any(Function))

    fireEvent.mouseUp(picker)

    expect(document.activeElement).toBe(input)
    expect(removeListenerSpy).toHaveBeenCalledWith('mouseup', expect.any(Function))
    expect(removeListenerSpy).toHaveBeenCalledWith('touchend', expect.any(Function))

    addListenerSpy.mockRestore()
    removeListenerSpy.mockRestore()
  })

  it('focuses the hex input on touch start and removes the document gesture listener on touch end', () => {
    render(<ColorPicker value="#ff0000" onChange={onChange} />)

    const input = screen.getByLabelText('Color value') as HTMLInputElement
    input.blur()

    const addListenerSpy = vi.spyOn(document, 'addEventListener')
    const removeListenerSpy = vi.spyOn(document, 'removeEventListener')

    const picker = document.querySelector<HTMLElement>('.react-colorful')!
    fireEvent.touchStart(picker)

    expect(document.activeElement).toBe(input)
    expect(addListenerSpy).toHaveBeenCalledWith('mouseup', expect.any(Function))
    expect(addListenerSpy).toHaveBeenCalledWith('touchend', expect.any(Function))

    fireEvent.touchEnd(picker)

    expect(document.activeElement).toBe(input)
    expect(removeListenerSpy).toHaveBeenCalledWith('mouseup', expect.any(Function))
    expect(removeListenerSpy).toHaveBeenCalledWith('touchend', expect.any(Function))

    addListenerSpy.mockRestore()
    removeListenerSpy.mockRestore()
  })
})

describe('ColorIndicator', () => {
  const onSwatchChange = vi.fn()
  const onTogglePicker = vi.fn()
  const onChange = vi.fn()

  const swatches = [
    { title: 'Red', hex: '#ff0000' },
    { title: 'Accent', accent: true },
    { title: 'Transparent', transparent: true },
  ]

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders color selector button', () => {
    render(
      <ColorIndicator
        value="#ff0000"
        swatches={swatches}
        onSwatchChange={onSwatchChange}
        onTogglePicker={onTogglePicker}
        onChange={onChange}
      />,
    )

    expect(screen.getByTestId('color-selector-button')).toBeInTheDocument()
  })

  it('opens popover on click', () => {
    render(
      <ColorIndicator
        value="#ff0000"
        swatches={swatches}
        onSwatchChange={onSwatchChange}
        onTogglePicker={onTogglePicker}
        onChange={onChange}
      />,
    )

    fireEvent.click(screen.getByTestId('color-selector-button').querySelector('button')!)
    expect(screen.getByTestId('color-picker-toggle')).toBeInTheDocument()
  })

  it('renders expanded picker', () => {
    render(
      <ColorIndicator
        value="#ff0000"
        swatches={swatches}
        isExpanded={true}
        onSwatchChange={onSwatchChange}
        onTogglePicker={onTogglePicker}
        onChange={onChange}
      />,
    )

    fireEvent.click(screen.getByTestId('color-selector-button').querySelector('button')!)
    expect(document.querySelector('.react-colorful')).toBeInTheDocument()
  })

  it('calls onSwatchChange when swatch is selected', () => {
    render(
      <ColorIndicator
        value="#ff0000"
        swatches={swatches}
        onSwatchChange={onSwatchChange}
        onTogglePicker={onTogglePicker}
        onChange={onChange}
      />,
    )

    fireEvent.click(screen.getByTestId('color-selector-button').querySelector('button')!)
    const swatch = screen.getByTitle('Red')
    fireEvent.click(swatch)

    expect(onSwatchChange).toHaveBeenCalledWith('#ff0000')
  })

  it('handles accent swatch selection', () => {
    render(
      <ColorIndicator
        value="#ff0000"
        swatches={swatches}
        onSwatchChange={onSwatchChange}
        onTogglePicker={onTogglePicker}
        onChange={onChange}
      />,
    )

    fireEvent.click(screen.getByTestId('color-selector-button').querySelector('button')!)
    const swatch = screen.getByTitle('Accent')
    fireEvent.click(swatch)

    expect(onSwatchChange).toHaveBeenCalledWith('accent')
  })

  it('handles transparent swatch selection', () => {
    render(
      <ColorIndicator
        value="#ff0000"
        swatches={swatches}
        onSwatchChange={onSwatchChange}
        onTogglePicker={onTogglePicker}
        onChange={onChange}
      />,
    )

    fireEvent.click(screen.getByTestId('color-selector-button').querySelector('button')!)
    const swatch = screen.getByTitle('Transparent')
    fireEvent.click(swatch)

    expect(onSwatchChange).toHaveBeenCalledWith('transparent')
  })

  it('keeps swatch elements stable across re-renders', () => {
    const { rerender } = render(
      <ColorIndicator
        value="#ff0000"
        swatches={swatches}
        onSwatchChange={onSwatchChange}
        onTogglePicker={onTogglePicker}
        onChange={onChange}
      />,
    )

    fireEvent.click(screen.getByTestId('color-selector-button').querySelector('button')!)
    const swatchBefore = screen.getByTitle('Red')

    rerender(
      <ColorIndicator
        value="#00ff00"
        swatches={swatches}
        onSwatchChange={onSwatchChange}
        onTogglePicker={onTogglePicker}
        onChange={onChange}
      />,
    )

    expect(screen.getByTitle('Red')).toBe(swatchBefore)
  })
})
