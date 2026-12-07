import type { SocialNetwork } from '@kobato/api/floor/settings/socials'
import type { ComponentType, SVGProps } from 'react'

type BrandIcon = ComponentType<SVGProps<SVGSVGElement>>

const iconsByFile = import.meta.glob<BrandIcon>('./brand/*.svg', {
  query: '?react',
  import: 'default',
  eager: true,
})

function brandIcon(network: SocialNetwork): BrandIcon {
  const icon = iconsByFile[`./brand/${network}.svg`]
  if (icon === undefined) {
    throw new Error(`Missing brand icon svg for the social network: ${network}`)
  }
  return icon
}

export const SOCIAL_NETWORK_ICONS: Record<SocialNetwork, BrandIcon> = {
  github: brandIcon('github'),
  x: brandIcon('x'),
  wechat: brandIcon('wechat'),
  weibo: brandIcon('weibo'),
  qq: brandIcon('qq'),
}
