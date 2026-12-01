import EyedropperIcon from '@kobato/inkling/assets/icons/inkling-eyedropper.svg?react'
import ImgBgIcon from '@kobato/inkling/assets/icons/inkling-img-bg.svg?react'
import { Button } from '@kobato/inkling/components/ui/Button'
import {
  resolveSelectedSwatchTitle,
  resolveSwatchDisplayColor,
  resolveSwatchValue,
} from '@kobato/inkling/components/ui/color-swatch'
import { Tooltip } from '@kobato/inkling/components/ui/Tooltip'
import { useClickOutside } from '@kobato/inkling/hooks/useClickOutside'
import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import { cx } from '@kobato/inkling/utils/cx'
import { getAccentColor } from '@kobato/inkling/utils/get-accent-color'
import { LexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import {
  type FragmentInstance,
  type ReactNode,
  type MouseEvent,
  type TouchEvent,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import { HexColorInput, HexColorPicker } from 'react-colorful'

interface ColorPickerProps {
  value: string
  eyedropper?: boolean
  hasTransparentOption?: boolean
  onChange: (color: string) => void
  children?: ReactNode
}

function useEditorRootElement(): HTMLElement | null {
  const composerContext = useContext(LexicalComposerContext)
  return composerContext?.[0]?.getRootElement() ?? null
}

declare global {
  interface Window {
    EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> }
  }
}

export function ConicRing() {
  return <div className="absolute inset-0 rounded-full bg-clip-content conic-ring p-0.75" />
}

export function ConicDisc() {
  return <div className="absolute inset-0 rounded-full conic-disc" />
}

export function ColorPicker({ value, eyedropper, hasTransparentOption, onChange, children }: ColorPickerProps) {
  const labels = useInklingLabels()
  const hexInputRef = useRef<FragmentInstance>(null)

  const stopPropagation = useCallback((e: MouseEvent | TouchEvent) => {
    e.stopPropagation()

    const isInputField = e.target instanceof HTMLInputElement

    if (isInputField) {
      return
    }

    hexInputRef.current?.focus()

    e.preventDefault()
  }, [])

  const gestureStopRef = useRef<(() => void) | null>(null)
  const stopUsingColorPicker = useCallback(() => {
    hexInputRef.current?.focus()

    const stop = gestureStopRef.current
    if (stop) {
      document.removeEventListener('mouseup', stop)
      document.removeEventListener('touchend', stop)
      gestureStopRef.current = null
    }
  }, [])

  const startUsingColorPicker = useCallback(() => {
    const stop = () => stopUsingColorPicker()
    gestureStopRef.current = stop
    document.addEventListener('mouseup', stop)
    document.addEventListener('touchend', stop)
  }, [stopUsingColorPicker])

  const openColorPicker = useCallback(
    async (e: MouseEvent) => {
      e.preventDefault()

      document.body.style.setProperty('pointer-events', 'none')

      if (!window.EyeDropper) {
        document.body.style.removeProperty('pointer-events')
        return
      }
      const eyeDropper = new window.EyeDropper()
      try {
        const result = await eyeDropper.open()
        onChange(result.sRGBHex)
      } catch {
      } finally {
        document.body.style.removeProperty('pointer-events')
        hexInputRef.current?.focus()
      }
    },
    [onChange],
  )

  useEffect(() => {
    hexInputRef.current?.focus()
  }, [])

  const editorRoot = useEditorRootElement()
  const hexValue = resolveSwatchDisplayColor(value, { transparentAs: '', rootElement: editorRoot })
  const focusHexInputOnClick = useCallback(() => {
    hexInputRef.current?.focus()
  }, [])

  return (
    <div onMouseDown={stopPropagation} onTouchStart={stopPropagation}>
      <HexColorPicker
        color={hexValue || '#ffffff'}
        onChange={onChange}
        onMouseDown={startUsingColorPicker}
        onTouchStart={startUsingColorPicker}
      />
      <div className="mt-3 flex gap-2">
        <div
          className={`relative flex w-full items-center rounded-lg border border-grey-100 bg-grey-100 px-3 py-1.5 font-sans text-sm font-normal text-grey-900 transition-colors placeholder:text-grey-500 focus-within:border-green focus-within:bg-white focus-within:shadow-focus-ring focus-within:outline-none dark:border-transparent dark:bg-grey-900 dark:text-white dark:selection:bg-grey-800 dark:placeholder:text-grey-700 dark:focus-within:border-green dark:hover:bg-grey-925 dark:focus:bg-grey-925`}
          onClick={focusHexInputOnClick}
        >
          <span className="mr-2 ml-1 text-grey-700">#</span>
          <Fragment ref={hexInputRef}>
            <HexColorInput
              aria-label={labels['aria.colorValue']}
              className="z-50 w-full bg-transparent"
              color={hexValue}
              onChange={onChange}
            />
          </Fragment>
          {eyedropper && !!window.EyeDropper && (
            <button
              className="absolute inset-y-0 right-3 z-50 my-auto size-4 p-hairline"
              type="button"
              onClick={(e) => void openColorPicker(e)}
            >
              <EyedropperIcon className="size-full stroke-2" />
            </button>
          )}
        </div>

        {hasTransparentOption && (
          <Button color="grey" value={labels['action.clear']} onClick={() => onChange('transparent')} />
        )}
        {children}
      </div>
    </div>
  )
}

interface ColorSwatchProps {
  hex?: string
  accent?: boolean
  transparent?: boolean
  title?: string
  isSelected?: boolean
  onSelect: (value: string) => void
}

function ColorSwatch({ hex, accent, transparent, title, isSelected, onSelect }: ColorSwatchProps) {
  const editorRoot = useEditorRootElement()
  const backgroundColor = accent ? getAccentColor(editorRoot) : hex
  const swatchStyle: { [key: `--${string}`]: string } = { '--swatch-bg': backgroundColor ?? 'transparent' }

  const ref = useRef<HTMLButtonElement | null>(null)

  const onSelectHandler = (e: MouseEvent): void => {
    e.preventDefault()

    const swatchValue = resolveSwatchValue({ hex, accent, transparent })
    if (swatchValue) {
      onSelect(swatchValue)
    }
  }

  return (
    <button
      ref={ref}
      className={cx(
        `group relative flex size-5 shrink-0 items-center rounded-full border border-grey-250 bg-(--swatch-bg) dark:border-grey-800`,
        isSelected && 'outline-2 outline-green',
      )}
      style={swatchStyle}
      title={title}
      type="button"
      onClick={onSelectHandler}
    >
      {transparent && (
        <div className="absolute top-0 left-0 z-10 w-swatch-slash origin-left rotate-45 border-b border-b-red" />
      )}
      <Tooltip label={title} />
    </button>
  )
}

export interface ColorSwatchData {
  hex?: string
  accent?: boolean
  transparent?: boolean
  image?: boolean
  title?: string
  customContent?: ReactNode
}

interface ColorIndicatorProps {
  value: string
  swatches: ColorSwatchData[]
  onSwatchChange: (value: string) => void
  onTogglePicker: (expanded: boolean) => void
  onChange: (value: string) => void
  isExpanded?: boolean
  eyedropper?: boolean
  hasTransparentOption?: boolean
  children?: ReactNode
  showChildren?: boolean
}

export function ColorIndicator({
  value,
  swatches,
  onSwatchChange,
  onTogglePicker,
  onChange,
  isExpanded,
  eyedropper,
  hasTransparentOption,
  children,
  showChildren,
}: ColorIndicatorProps) {
  const labels = useInklingLabels()
  const [isOpen, setIsOpen] = useState<boolean>(false)
  const popoverRef = useRef<HTMLDivElement | null>(null)

  useClickOutside(isOpen, popoverRef, () => setIsOpen(false))

  const stopPropagation = useCallback((e: MouseEvent | TouchEvent) => {
    e.stopPropagation()
    e.preventDefault()
  }, [])

  const editorRoot = useEditorRootElement()
  const backgroundColor = resolveSwatchDisplayColor(value, { transparentAs: 'white', rootElement: editorRoot })
  const indicatorSwatchStyle: { [key: `--${string}`]: string } = { '--swatch-bg': backgroundColor }
  let selectedSwatch: string | undefined = resolveSelectedSwatchTitle(value, swatches)
  if (isExpanded) {
    selectedSwatch = undefined
  }

  const handleColorPickerChange = (newValue: string): void => {
    onChange(newValue)
  }

  const toggleSwatchStyle: { [key: `--${string}`]: string } = { '--swatch-bg': value }
  return (
    <div className="relative" data-testid="color-selector-button">
      <button
        className={`relative size-6 cursor-pointer rounded-full ${value ? 'p-0.5' : 'border-grey-200 dark:border-grey-800 border'}`}
        type="button"
        onClick={() => {
          setIsOpen(!isOpen)
        }}
      >
        {value && <ConicRing />}
        <span
          className={cx(
            'block size-full rounded-full border-2 border-white bg-(--swatch-bg) dark:border-grey-950',
            value === 'image' && 'flex items-center justify-center',
          )}
          style={indicatorSwatchStyle}
        >
          {value === 'image' && <ImgBgIcon className="size-3.5" />}
          {value === 'transparent' && (
            <div className="absolute top-0.75 left-0.75 z-10 w-swatch-slash origin-left rotate-45 border-b border-b-red" />
          )}
        </span>
      </button>

      {isOpen && (
        <div
          ref={popoverRef}
          className={cx(
            'absolute -right-3 bottom-full z-10 mb-2 flex flex-col gap-3 rounded-lg bg-white p-3 shadow transition-width duration-200 ease-in-out dark:bg-grey-900',
            (isExpanded || showChildren) && 'min-w-74',
          )}
          onClick={stopPropagation}
          onMouseDown={stopPropagation}
          onTouchStart={stopPropagation}
        >
          {!isExpanded && children}
          {isExpanded && (
            <ColorPicker
              eyedropper={eyedropper}
              hasTransparentOption={hasTransparentOption}
              value={value}
              onChange={handleColorPickerChange}
            />
          )}
          {showChildren && children}
          <div className="flex justify-end gap-1">
            <div className={`flex items-center gap-1`}>
              {swatches.map(({ customContent, ...swatch }) =>
                customContent ? (
                  <Fragment key={swatch.title}>{customContent}</Fragment>
                ) : (
                  <ColorSwatch
                    key={swatch.title}
                    isSelected={selectedSwatch === swatch.title}
                    onSelect={(val) => {
                      onSwatchChange(val)
                    }}
                    {...swatch}
                  />
                ),
              )}
            </div>
            <button
              aria-label={labels['aria.pickColor']}
              className={`group relative size-6 rounded-full ${!selectedSwatch ? 'p-0.5' : 'border-grey-200 dark:border-grey-800 border'}`}
              data-testid="color-picker-toggle"
              type="button"
              onClick={() => {
                onTogglePicker(!isExpanded)
              }}
            >
              {!selectedSwatch ? (
                <>
                  <ConicRing />
                  <span
                    className="block size-full rounded-full border-2 border-white bg-(--swatch-bg) dark:border-grey-950"
                    style={toggleSwatchStyle}
                  >
                    {value === 'transparent' && (
                      <div className="absolute top-0.75 left-0.75 z-10 w-swatch-slash origin-left rotate-45 border-b border-b-red" />
                    )}
                  </span>
                </>
              ) : (
                <ConicDisc />
              )}
              <Tooltip label={labels['aria.pickColor']} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
