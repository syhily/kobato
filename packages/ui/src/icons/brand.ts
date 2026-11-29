import type { SocialNetwork } from '@kobato/api/floor/settings/socials'
import type { ComponentType, SVGProps } from 'react'

import GithubIcon from '@kobato/ui/icons/brand/github.svg?react'
import QQIcon from '@kobato/ui/icons/brand/qq.svg?react'
import WechatIcon from '@kobato/ui/icons/brand/wechat.svg?react'
import WeiboIcon from '@kobato/ui/icons/brand/weibo.svg?react'
import XIcon from '@kobato/ui/icons/brand/x.svg?react'

export const SOCIAL_NETWORK_ICONS: Record<SocialNetwork, ComponentType<SVGProps<SVGSVGElement>>> = {
  github: GithubIcon,
  x: XIcon,
  wechat: WechatIcon,
  weibo: WeiboIcon,
  qq: QQIcon,
}
