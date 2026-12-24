import type { ImgHTMLAttributes, Ref } from 'react'

import { getImageSrcset, getImageUrl } from '@kobato/api/floor/assets/images'
import { useAssetsSettings, useSiteIdentity } from '@kobato/sdk/document/blog-settings-context'
import { cn } from '@kobato/sdk/document/cn'
import { useImageLoaded } from '@kobato/sdk/document/use-image-loaded'
import { useThumbhashBackground } from '@kobato/sdk/document/use-thumbhash-bg'

export interface RawImageProps extends Omit<
  ImgHTMLAttributes<HTMLImageElement>,
  'src' | 'width' | 'height' | 'ref' | 'style'
> {
  src: string
  alt: string
  width: number
  height: number
  thumbhash?: string
  quality?: number
  sizes?: string
  ref?: Ref<HTMLImageElement>
  assetHost?: string
  urlTemplate?: string
  siteOrigin?: string
  localTransforms?: boolean
  fit?: 'cover'
  fill?: boolean
  radius?: 'base' | 'sm' | 'md' | 'lg' | 'full' | 'none'
  zoom?: boolean
  shadow?: 'lg' | '2xl'
  block?: boolean
}

export const DARK_IMAGE_DIM_CLASS = 'transition-filter duration-300 dark:image-dim'

export function RawImage({
  src,
  alt,
  width,
  height,
  thumbhash,
  quality,
  sizes,
  assetHost,
  urlTemplate,
  siteOrigin,
  localTransforms,
  loading = 'lazy',
  decoding = 'async',
  className,
  fit,
  fill,
  radius,
  zoom,
  shadow,
  block,
  onLoad,
  ref: externalRef,
  ...rest
}: RawImageProps) {
  const { ref, loaded, handleLoad } = useImageLoaded(externalRef, onLoad)
  const thumbhashUrl = useThumbhashBackground(thumbhash, loaded)
  const srcset =
    sizes !== undefined && sizes !== ''
      ? getImageSrcset({
          src,
          width,
          height,
          quality,
          assetHost: assetHost ?? '',
          urlTemplate,
          siteOrigin,
          localTransforms,
        })
      : undefined
  const thumbhashStyle: { [key: `--${string}`]: string | undefined } = {
    '--thumbhash-bg': thumbhashUrl === undefined ? undefined : `url("${thumbhashUrl}")`,
  }

  return (
    <img
      {...rest}
      ref={ref}
      src={getImageUrl({
        src,
        width,
        height,
        quality,
        assetHost: assetHost ?? '',
        urlTemplate,
        siteOrigin,
        localTransforms,
      })}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      decoding={decoding}
      sizes={sizes}
      srcSet={srcset}
      className={cn(
        DARK_IMAGE_DIM_CLASS,
        thumbhashUrl !== undefined && 'bg-(image:--thumbhash-bg) bg-cover bg-center bg-no-repeat',
        fit === 'cover' && 'object-cover',
        fill && 'size-full',
        radius === 'base' && 'rounded',
        radius === 'sm' && 'rounded-sm',
        radius === 'md' && 'rounded-md',
        radius === 'lg' && 'rounded-lg',
        radius === 'full' && 'rounded-full',
        radius === 'none' && 'rounded-none',
        zoom && 'transition-transform duration-300 group-hover:scale-105',
        shadow === 'lg' && 'shadow-lg',
        shadow === '2xl' && 'shadow-2xl',
        block && 'block',
        className,
      )}
      style={thumbhashStyle}
      onLoad={handleLoad}
    />
  )
}

export function Image(props: Omit<RawImageProps, 'assetHost' | 'urlTemplate' | 'localTransforms' | 'siteOrigin'>) {
  const { asset, storage } = useAssetsSettings()
  const { website } = useSiteIdentity()
  return (
    <RawImage
      {...props}
      assetHost={asset.host}
      urlTemplate={storage.urlTemplate}
      localTransforms={!storage.enabled}
      siteOrigin={website}
    />
  )
}
