import ImgBgIcon from '@kobato/inkling/assets/icons/inkling-img-bg.svg?react'
import { Tooltip } from '@kobato/inkling/components/ui/Tooltip'
import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import { cx } from '@kobato/inkling/utils/cx'

export const ImageUploadSwatch = ({
  showBackgroundImage,
  onClickHandler,
  dataTestId,
}: {
  showBackgroundImage?: boolean
  onClickHandler?: () => void
  dataTestId?: string
}) => {
  const labels = useInklingLabels()

  return (
    <button
      className={cx(
        `group relative flex size-6 shrink-0 items-center justify-center rounded-full border border-grey-300 bg-grey-100 text-black`,
        showBackgroundImage && 'outline-2 outline-green',
      )}
      data-testid={dataTestId}
      title={labels['color.image']}
      type="button"
      onClick={onClickHandler}
    >
      <ImgBgIcon className="size-3.5" />
      <Tooltip label={labels['color.image']} />
    </button>
  )
}
