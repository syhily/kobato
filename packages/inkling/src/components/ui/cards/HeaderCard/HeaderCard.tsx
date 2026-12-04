import type { DragHandlerLike, FileUploaderLike } from '@kobato/inkling/components/ui/cards/card-ui-types'
import type { InitialEditorStateType, LexicalEditor } from 'lexical'

import CenterAlignIcon from '@kobato/inkling/assets/icons/inkling-align-center.svg?react'
import LeftAlignIcon from '@kobato/inkling/assets/icons/inkling-align-left.svg?react'
import ExpandIcon from '@kobato/inkling/assets/icons/inkling-expand.svg?react'
import ImgBgIcon from '@kobato/inkling/assets/icons/inkling-img-bg.svg?react'
import ImgFullIcon from '@kobato/inkling/assets/icons/inkling-img-full.svg?react'
import ImgRegularIcon from '@kobato/inkling/assets/icons/inkling-img-regular.svg?react'
import ImgWideIcon from '@kobato/inkling/assets/icons/inkling-img-wide.svg?react'
import LayoutSplitIcon from '@kobato/inkling/assets/icons/inkling-layout-split.svg?react'
import ShrinkIcon from '@kobato/inkling/assets/icons/inkling-shrink.svg?react'
import InklingNestedEditor from '@kobato/inkling/components/InklingNestedEditor'
import { Button } from '@kobato/inkling/components/ui/Button'
import { IconButton } from '@kobato/inkling/components/ui/IconButton'
import { MediaUploader } from '@kobato/inkling/components/ui/MediaUploader'
import { ReadOnlyOverlay } from '@kobato/inkling/components/ui/ReadOnlyOverlay'
import {
  ButtonGroupSetting,
  ColorPickerSetting,
  InputSetting,
  InputUrlSetting,
  MediaUploadSetting,
  SettingsPanel,
  ToggleSetting,
} from '@kobato/inkling/components/ui/SettingsPanel'
import { Tooltip } from '@kobato/inkling/components/ui/Tooltip'
import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import {
  headerHexColor,
  matchingHeaderTextColor,
  resolveHeaderImageTextColor,
} from '@kobato/inkling/nodes/header/header-accent-color'
import trackEvent from '@kobato/inkling/utils/analytics'
import { cx } from '@kobato/inkling/utils/cx'
import { isEditorEmpty } from '@kobato/inkling/utils/is-editor-empty'
import { LexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import {
  type ChangeEvent,
  type FocusEvent,
  type RefObject,
  type MouseEvent,
  useContext,
  useEffect,
  useEffectEvent,
  useState,
} from 'react'
export interface HeaderCardViewModel {
  alignment?: string
  backgroundColor?: string
  backgroundImageSrc?: string
  backgroundSize?: 'cover' | 'contain'
  buttonColor?: string
  buttonEnabled?: boolean
  buttonText?: string
  buttonTextColor?: string
  buttonUrl?: string
  isEditing?: boolean
  isSwapped?: boolean
  layout?: 'regular' | 'wide' | 'full' | 'split'
  showBackgroundImage?: boolean
  textColor?: string
}

export interface HeaderCardHandlers {
  handleAlignment: (alignment: string) => void
  handleBackgroundColor: (color: string, matchingTextColor: string) => void
  handleBackgroundSize: (size: string) => void
  handleButtonColor: (color: string, matchingTextColor: string) => void
  handleButtonEnabled: () => void
  handleButtonText: (event: ChangeEvent<HTMLInputElement>) => void
  handleButtonTextBlur: (event: FocusEvent<HTMLInputElement>) => void
  handleButtonUrl: (value: string) => void
  handleButtonUrlBlur: (event: FocusEvent<HTMLInputElement>) => void
  handleClearBackgroundImage: () => void
  handleHideBackgroundImage: () => void
  handleLayout: (layout: string) => void
  handleShowBackgroundImage: () => void
  handleSwapLayout: () => void
  handleTextColor: (color: string) => void
}

export interface HeaderCardUpload {
  fileUploader?: FileUploaderLike
  imageDragHandler: DragHandlerLike
  isPinturaEnabled?: boolean
  openImageEditor: (options: { image: string; handleSave: (blob: Blob) => void }) => void
  setFileInputRef: (ref: RefObject<HTMLInputElement | null>) => void
  onFileChange: (files: File[]) => void
}

export interface HeaderCardEditors {
  headerTextEditor: LexicalEditor
  headerTextEditorInitialState?: InitialEditorStateType
  subheaderTextEditor: LexicalEditor
  subheaderTextEditorInitialState?: InitialEditorStateType
}

interface HeaderCardProps {
  view: HeaderCardViewModel
  handlers: HeaderCardHandlers
  upload: HeaderCardUpload
  editors: HeaderCardEditors
}

export function HeaderCard({ view, handlers, upload, editors }: HeaderCardProps) {
  const {
    alignment,
    backgroundColor,
    backgroundImageSrc,
    backgroundSize,
    buttonColor,
    buttonEnabled,
    buttonText,
    buttonTextColor,
    buttonUrl,
    isEditing,
    isSwapped,
    layout,
    showBackgroundImage,
    textColor,
  } = view
  const {
    handleAlignment,
    handleBackgroundColor,
    handleBackgroundSize,
    handleButtonColor,
    handleButtonEnabled,
    handleButtonText,
    handleButtonTextBlur,
    handleButtonUrl,
    handleClearBackgroundImage,
    handleHideBackgroundImage,
    handleLayout,
    handleShowBackgroundImage,
    handleSwapLayout,
    handleTextColor,
  } = handlers
  const { fileUploader, imageDragHandler, isPinturaEnabled, openImageEditor, setFileInputRef, onFileChange } = upload
  const { headerTextEditor, headerTextEditorInitialState, subheaderTextEditor, subheaderTextEditorInitialState } =
    editors

  const labels = useInklingLabels()
  const [expandedPicker, setExpandedPicker] = useState<'background' | 'button' | null>(null)

  const composerContext = useContext(LexicalComposerContext)
  const editorRoot = composerContext?.[0]?.getRootElement() ?? null

  const isSplitLayout = layout === 'split'
  const resolveImageTextColor = useEffectEvent(() => resolveHeaderImageTextColor(backgroundImageSrc, layout))
  const updateTextColor = useEffectEvent((color: string) => {
    handleTextColor(color)
  })

  useEffect(() => {
    let cancelled = false
    if (backgroundImageSrc && !isSplitLayout) {
      void resolveImageTextColor().then((color) => {
        if (color && !cancelled) {
          updateTextColor(color)
        }
      })
    }
    return () => {
      cancelled = true
    }
  }, [backgroundImageSrc, isSplitLayout])

  const syncBackgroundColor = useEffectEvent(() => {
    if (backgroundColor) {
      handleBackgroundColor(backgroundColor, matchingHeaderTextColor(backgroundColor, editorRoot))
    }
  })

  useEffect(() => {
    if (isSplitLayout) {
      syncBackgroundColor()
    }
  }, [isSplitLayout])

  const layoutChildren = [
    {
      label: labels['settings.layout.regular'],
      name: 'regular',
      Icon: ImgRegularIcon,
      dataTestId: 'header-layout-regular',
    },
    {
      label: labels['settings.layout.wide'],
      name: 'wide',
      Icon: ImgWideIcon,
      dataTestId: 'header-layout-wide',
    },
    {
      label: labels['settings.layout.full'],
      name: 'full',
      Icon: ImgFullIcon,
      dataTestId: 'header-layout-full',
    },
    {
      label: labels['settings.layout.split'],
      name: 'split',
      Icon: LayoutSplitIcon,
      dataTestId: 'header-layout-split',
    },
  ]

  const alignmentChildren = [
    {
      label: labels['settings.alignment.left'],
      name: 'left',
      Icon: LeftAlignIcon,
      dataTestId: 'header-alignment-left',
    },
    {
      label: labels['settings.alignment.center'],
      name: 'center',
      Icon: CenterAlignIcon,
      dataTestId: 'header-alignment-center',
    },
  ]

  const { isLoading, progress } = fileUploader || {}

  const headerPlaceholder =
    layout === 'split' ? labels['header.heading.placeholder.split'] : labels['header.heading.placeholder']
  const subheaderPlaceholder =
    layout === 'split' ? labels['header.subheading.placeholder.split'] : labels['header.subheading.placeholder']

  const imageWrapperStyle: { [key: `--${string}`]: string } = {
    '--header-bg-color': 'var(--color-white)',
    '--header-bg-image': `url(${backgroundImageSrc})`,
    '--header-bg-position': 'center center',
    '--header-bg-size': 'cover',
    '--header-fg-color': headerHexColor(textColor || '', editorRoot),
  }

  const colorWrapperStyle: { [key: `--${string}`]: string } = {
    '--header-bg-color': headerHexColor(backgroundColor || '', editorRoot),
    '--header-fg-color': headerHexColor(textColor || '', editorRoot),
  }

  const fallbackWrapperStyle: { [key: `--${string}`]: string } = {
    '--header-bg-color': 'var(--color-transparent)',
    '--header-bg-image': `url("data:image/svg+xml,%3Csvg width='24' height='24' viewBox='0 0 24 24' xmlns='http://www.w3.org/2000/svg'%3E%3Ctitle%3ERectangle%3C/title%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cpath fill='%23F2F6F8' d='M0 0h24v24H0z'/%3E%3Cpath fill='%23E5ECF0' d='M0 0h12v12H0zM12 12h12v12H12z'/%3E%3C/g%3E%3C/svg%3E")`,
    '--header-fg-color': headerHexColor(textColor || '', editorRoot),
  }

  const toggleBackgroundSize = (event: MouseEvent) => {
    event.stopPropagation()
    if (backgroundSize === 'cover') {
      handleBackgroundSize('contain')
      trackEvent('header Card Toggle Size', { size: 'contain' })
    } else {
      handleBackgroundSize('cover')
      trackEvent('header Card Toggle Size', { size: 'cover' })
    }
  }

  const toggleSwapped = () => {
    trackEvent('header Card Toggle Swapped', { swapped: !isSwapped })
    handleSwapLayout()
  }

  const toggleButton = () => {
    trackEvent('header card button toggled', { buttonEnabled: !buttonEnabled })
    handleButtonEnabled()
  }

  const correctedBackgroundSize = backgroundSize === 'contain' && backgroundImageSrc ? 'contain' : 'cover'

  const buttonAlignmentClass = alignment === 'center' ? 'text-center' : 'text-left'

  const getButtonSize = (layoutString: string) => (layoutString === 'full' ? 'large' : 'medium')

  const buttonStyle: { [key: `--${string}`]: string } = {
    '--header-button-bg': headerHexColor(buttonColor || 'var(--color-header-button-ink)', editorRoot),
    '--header-button-fg': headerHexColor(buttonTextColor || 'var(--color-white)', editorRoot),
  }

  return (
    <>
      <div
        className="flex w-full bg-(--header-bg-color) bg-(image:--header-bg-image) bg-size-(--header-bg-size) bg-position-(--header-bg-position) font-sans text-(--header-fg-color) transition-colors ease-in-out"
        data-testid={'header-card-container'}
        style={
          backgroundImageSrc && layout !== 'split' && textColor
            ? imageWrapperStyle
            : backgroundColor && textColor
              ? colorWrapperStyle
              : fallbackWrapperStyle
        }
      >
        <div
          className={cx(
            'flex w-full flex-col transition-colors ease-in-out sm:flex-row',
            layout === 'split' && isSwapped && 'flex-col-reverse sm:flex-row-reverse',
            (layout === 'full' || (layout === 'split' && correctedBackgroundSize === 'contain')) &&
              'mx-auto w-195 xs:w-205 md:w-215 lg:w-240 xl:w-285',
            layout === 'split' && '[&>*:first-child]:sm:w-1/2',
            layout === 'split' &&
              correctedBackgroundSize === 'contain' &&
              '[&>*:first-child]:sm:my-10 [&>*:first-child]:md:my-14',
            layout === 'split' &&
              !isSwapped &&
              correctedBackgroundSize === 'contain' &&
              '[&>*:first-child]:mt-10 [&>*:first-child]:px-3 [&>*:first-child]:xs:px-13 [&>*:first-child]:sm:pr-0 [&>*:first-child]:sm:pl-8 [&>*:first-child]:md:pl-8 [&>*:first-child]:lg:pl-0',
            layout === 'split' &&
              isSwapped &&
              correctedBackgroundSize === 'contain' &&
              '[&>*:first-child]:mb-10 [&>*:first-child]:px-3 [&>*:first-child]:xs:px-13 [&>*:first-child]:sm:pr-8 [&>*:first-child]:sm:pl-0 [&>*:first-child]:md:pr-8 [&>*:first-child]:lg:pr-0',
            layout === 'split' && correctedBackgroundSize === 'cover' && '[&>div>img]:aspect-3/2',
            backgroundImageSrc && layout === 'split' && correctedBackgroundSize === 'contain' && 'items-center',
          )}
          data-testid={'header-card-content'}
        >
          {layout === 'split' && (
            <MediaUploader
              additionalActions={
                <>
                  <IconButton
                    dataTestId="media-upload-size"
                    Icon={backgroundSize === 'cover' ? ShrinkIcon : ExpandIcon}
                    label={
                      backgroundSize === 'cover'
                        ? labels['header.backgroundSize.contain']
                        : labels['header.backgroundSize.cover']
                    }
                    onClick={toggleBackgroundSize}
                  />
                </>
              }
              alt={labels['alt.backgroundImage']}
              backgroundSize={backgroundSize}
              desc={labels['upload.header.desc']}
              dragHandler={imageDragHandler}
              errors={fileUploader?.errors}
              icon="image"
              isEditing={isEditing}
              isLoading={isLoading}
              isPinturaEnabled={isPinturaEnabled}
              mimeTypes={['image/*']}
              openImageEditor={openImageEditor}
              progress={progress}
              size="large"
              src={backgroundImageSrc}
              onFileChange={onFileChange}
              onRemoveMedia={handleClearBackgroundImage}
            />
          )}

          <div
            className={cx(
              'mx-auto flex w-full flex-1 flex-col justify-center',
              alignment === 'center' && 'items-center',
              layout === 'regular' && 'p-10 sm:py-15 md:px-15 md:py-25 lg:px-20',
              layout === 'wide' && 'max-w-185 p-10 sm:py-15 md:px-20 md:py-35 lg:px-0',
              layout === 'full' && 'px-3 py-10 xs:px-13 sm:py-15 md:px-8 md:py-30 lg:px-0 lg:py-35 xl:py-45',
              layout === 'split' && 'p-10 sm:py-15 md:px-15 md:py-30 lg:px-20 lg:py-40',
              !isSwapped &&
                layout === 'split' &&
                correctedBackgroundSize === 'contain' &&
                'px-3 xs:px-13 sm:px-8 md:pr-8 lg:pr-0',
              isSwapped &&
                layout === 'split' &&
                correctedBackgroundSize === 'contain' &&
                'px-3 xs:px-13 sm:px-8 md:pl-8 lg:pl-0',
            )}
          >
            {
              <InklingNestedEditor
                dataTestId="header-heading-editor"
                focusNext={subheaderTextEditor}
                focusOnMount={true}
                hasSettingsPanel={true}
                hiddenFormats={['bold']}
                initialEditor={headerTextEditor}
                initialEditorState={headerTextEditorInitialState}
                nodes="minimal"
                placeholderClassName={cx(
                  'leading-heading! font-bold! tracking-tight! opacity-50',
                  alignment === 'center' && 'text-center',
                  layout === 'regular' && 'text-3xl sm:text-4xl',
                  (layout === 'wide' || layout === 'split') && 'text-3xl sm:text-4xl md:text-5xl',
                  layout === 'full' && 'text-3xl sm:text-4xl md:text-5xl lg:text-6xl',
                )}
                placeholderText={headerPlaceholder}
                singleParagraph={true}
                textClassName={cx(
                  'inkling-lexical-heading relative w-full font-bold whitespace-normal caret-current',
                  !isEditing && isEditorEmpty(headerTextEditor) ? 'hidden' : 'peer',
                  alignment === 'center' && 'text-center [&:has(.placeholder)]:w-fit [&:has(.placeholder)]:text-left',
                  layout === 'regular' && 'heading-small',
                  (layout === 'wide' || layout === 'split') && 'heading-medium',
                  layout === 'full' && 'heading-large',
                )}
              />
            }

            {
              <InklingNestedEditor
                dataTestId="header-subheader-editor"
                defaultInklingEnterBehaviour={true}
                hasSettingsPanel={true}
                initialEditor={subheaderTextEditor}
                initialEditorState={subheaderTextEditorInitialState}
                nodes="minimal"
                placeholderClassName={cx(
                  'leading-snug! font-medium! tracking-tight! opacity-60',
                  alignment === 'center' && 'text-center',
                  layout === 'regular' && 'text-lg sm:text-xl',
                  (layout === 'wide' || layout === 'split') && 'text-lg leading-snug sm:text-xl md:text-subhead-md',
                  layout === 'full' && 'text-lg sm:text-xl md:text-subhead-md lg:text-subhead-lg xl:max-w-220',
                )}
                placeholderText={subheaderPlaceholder}
                singleParagraph={true}
                textClassName={cx(
                  'inkling-lexical-subheading relative w-full whitespace-normal caret-current',
                  !isEditing && isEditorEmpty(subheaderTextEditor) ? 'hidden' : 'peer',
                  alignment === 'center' && 'text-center [&:has(.placeholder)]:w-fit [&:has(.placeholder)]:text-left',
                  layout === 'regular' && 'subheading-small mt-2!',
                  (layout === 'wide' || layout === 'split') && 'subheading-medium mt-3!',
                  layout === 'full' && 'subheading-large mt-3! xl:max-w-220',
                )}
              />
            }

            {buttonEnabled && (
              <div
                className={`${buttonAlignmentClass} w-full [&>button]:bg-(--header-button-bg) [&>button]:text-(--header-button-fg) ${layout === 'regular' ? 'peer-[.inkling-lexical]:mt-8' : layout === 'wide' ? 'peer-[.inkling-lexical]:mt-8 md:w-2/3' : layout === 'full' ? 'peer-[.inkling-lexical]:mt-8 md:w-2/3 md:peer-[.inkling-lexical]:mt-8 xl:w-1/2' : 'max-w-125 peer-[.inkling-lexical]:mt-8 md:peer-[.inkling-lexical]:mt-8'}`}
                style={buttonStyle}
              >
                <Button
                  dataTestId="header-card-button"
                  disabled={true}
                  placeholder={labels['button.text.placeholder']}
                  size={getButtonSize(layout || 'regular')}
                  value={buttonText || ''}
                />
              </div>
            )}
          </div>
        </div>

        {!isEditing && <ReadOnlyOverlay />}
      </div>

      {isEditing && (
        <SettingsPanel cardWidth={layout}>
          <ButtonGroupSetting
            buttons={layoutChildren}
            label={labels['settings.layout']}
            selectedName={layout}
            onClick={handleLayout}
          />

          {layout === 'split' && (
            <ToggleSetting
              dataTestId="header-swapped"
              isChecked={!!isSwapped}
              label={labels['settings.flipLayout']}
              onChange={toggleSwapped}
            />
          )}

          <ButtonGroupSetting
            buttons={alignmentChildren}
            label={labels['settings.alignment']}
            selectedName={alignment}
            onClick={handleAlignment}
          />

          <ColorPickerSetting
            dataTestId="header-background-color"
            eyedropper={layout === 'split'}
            hasTransparentOption={true}
            isExpanded={expandedPicker === 'background'}
            label={labels['settings.background']}
            swatches={[
              ...(layout !== 'split'
                ? [
                    {
                      title: labels['color.image'],
                      customContent: (
                        <button
                          className={cx(
                            `group relative flex size-6 shrink-0 items-center justify-center rounded-full border border-grey-300 bg-grey-100 text-black`,
                            showBackgroundImage && 'outline-2 outline-green',
                          )}
                          data-testid="header-background-image-toggle"
                          title={labels['color.image']}
                          type="button"
                          onClick={() => {
                            handleShowBackgroundImage()
                            setExpandedPicker(null)
                          }}
                        >
                          <ImgBgIcon className="size-3.5" />
                          <Tooltip label={labels['color.image']} />
                        </button>
                      ),
                    },
                  ]
                : []),
              { title: labels['color.black'], hex: '#000000' },
              { title: labels['color.grey'], hex: '#F0F0F0' },
              { title: labels['color.brandColor'], accent: true },
            ]}
            value={showBackgroundImage && layout !== 'split' ? 'image' : backgroundColor || ''}
            onPickerChange={(color) => handleBackgroundColor(color, matchingHeaderTextColor(color, editorRoot))}
            onSwatchChange={(color) => {
              handleBackgroundColor(color, matchingHeaderTextColor(color, editorRoot))
              setExpandedPicker(null)
            }}
            onTogglePicker={(isExpanded) => {
              if (isExpanded) {
                if (layout !== 'split') {
                  handleHideBackgroundImage()
                }

                if (backgroundColor) {
                  handleBackgroundColor(backgroundColor, matchingHeaderTextColor(backgroundColor, editorRoot))
                }
              }

              setExpandedPicker(isExpanded ? 'background' : null)
            }}
          >
            <div className={cx('min-w-74 [&_img]:w-full', (!showBackgroundImage || layout === 'split') && 'hidden')}>
              <MediaUploadSetting
                alt={labels['alt.backgroundImage']}
                borderStyle="rounded"
                errors={fileUploader?.errors}
                hideLabel={layout !== 'split'}
                icon="file"
                isDraggedOver={imageDragHandler?.isDraggedOver}
                isLoading={isLoading}
                isPinturaEnabled={isPinturaEnabled}
                label={labels['settings.backgroundImage']}
                mimeTypes={['image/*']}
                openImageEditor={openImageEditor}
                placeholderRef={imageDragHandler?.setRef ?? undefined}
                progress={progress}
                setFileInputRef={setFileInputRef}
                size="xsmall"
                src={backgroundImageSrc}
                stacked={true}
                onFileChange={onFileChange}
                onRemoveMedia={() => {
                  handleClearBackgroundImage()
                  handleTextColor(matchingHeaderTextColor(backgroundColor || '', editorRoot))
                }}
              />
            </div>
          </ColorPickerSetting>

          <ToggleSetting
            dataTestId="header-button-toggle"
            isChecked={!!buttonEnabled}
            label={labels['settings.button']}
            onChange={toggleButton}
          />
          {buttonEnabled && (
            <>
              <ColorPickerSetting
                dataTestId="header-button-color"
                eyedropper={layout === 'split'}
                isExpanded={expandedPicker === 'button'}
                label={labels['settings.buttonColor']}
                swatches={[
                  { title: labels['color.white'], hex: '#ffffff' },
                  { title: labels['color.black'], hex: '#000000' },
                  { title: labels['color.brandColor'], accent: true },
                ]}
                value={buttonColor || ''}
                onPickerChange={(color) => handleButtonColor(color, matchingHeaderTextColor(color, editorRoot))}
                onSwatchChange={(color) => {
                  handleButtonColor(color, matchingHeaderTextColor(color, editorRoot))
                  setExpandedPicker(null)
                }}
                onTogglePicker={(isExpanded) => {
                  setExpandedPicker(isExpanded ? 'button' : null)
                }}
              />
              <InputSetting
                dataTestId="header-button-text"
                label={labels['settings.buttonText']}
                placeholder={labels['button.text.placeholder']}
                value={buttonText || ''}
                onBlur={handleButtonTextBlur}
                onChange={handleButtonText}
              />
              <InputUrlSetting
                dataTestId="header-button-url"
                label={labels['settings.buttonUrl']}
                value={buttonUrl || ''}
                onChange={handleButtonUrl}
              />
            </>
          )}
        </SettingsPanel>
      )}
    </>
  )
}
