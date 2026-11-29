import type { SocialNetwork } from '@kobato/api/floor/settings/socials'
import type { ComponentType, SVGProps } from 'react'

import GithubIcon from '@/ui/design/icons/brand/github.svg?react'
import QQIcon from '@/ui/design/icons/brand/qq.svg?react'
import WechatIcon from '@/ui/design/icons/brand/wechat.svg?react'
import WeiboIcon from '@/ui/design/icons/brand/weibo.svg?react'
import XIcon from '@/ui/design/icons/brand/x.svg?react'

export const SOCIAL_NETWORK_ICONS: Record<SocialNetwork, ComponentType<SVGProps<SVGSVGElement>>> = {
  github: GithubIcon,
  x: XIcon,
  wechat: WechatIcon,
  weibo: WeiboIcon,
  qq: QQIcon,
}
