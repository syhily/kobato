import type { ImgHTMLAttributes } from 'react'

import { brandingVersionSuffix } from '@kobato/api/floor/settings/presentation'
import { useAssetsSettingsOptional } from '@kobato/sdk/document/blog-settings-context'

import { cn } from '@/ui/design/lib/cn'

export interface BrandLogoProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  className?: string
  alt: string
  fill?: boolean
  fit?: 'height' | 'nav'
}

export function BrandLogo({ className, alt, fill, fit, ...rest }: BrandLogoProps) {
  const assets = useAssetsSettingsOptional()
  const light = brandingVersionSuffix(assets?.branding?.logoLargeSvg)
  const dark = brandingVersionSuffix(assets?.branding?.logoLargeDarkSvg)
  const sizing = cn(fill && 'size-full', fit === 'height' && 'h-full w-auto', fit === 'nav' && 'max-h-9 md:max-h-10')
  return (
    <>
      <img
        src={`/logo-large.svg${light}`}
        alt={alt}
        className={cn('block select-none dark:hidden', sizing, className)}
        {...rest}
      />
      <img
        src={`/logo-large-dark.svg${dark}`}
        alt={alt}
        className={cn('hidden select-none dark:block', sizing, className)}
        aria-hidden
        {...rest}
      />
    </>
  )
}
