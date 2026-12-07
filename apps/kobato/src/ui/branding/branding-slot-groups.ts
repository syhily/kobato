import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { BrandingSlot } from '@kobato/api/floor/settings/sections/assets'

export interface SlotMeta {
  slot: BrandingSlot
  labelId: UiMessageId
  publicPath: string
  accept: '.svg' | '.ico' | '.png'
  maxBytes: number
  purposeId: UiMessageId
  specId: UiMessageId
  darkPreview?: boolean
}

export interface SlotGroup {
  titleId: UiMessageId
  descriptionId: UiMessageId
  slots: SlotMeta[]
}

export const SLOT_GROUPS: readonly SlotGroup[] = [
  {
    titleId: 'admin.branding.group.favicon.title',
    descriptionId: 'admin.branding.group.favicon.description',
    slots: [
      {
        slot: 'faviconSvg',
        labelId: 'admin.branding.slot.faviconSvg.label',
        publicPath: '/favicon.svg',
        accept: '.svg',
        maxBytes: 50 * 1024,
        purposeId: 'admin.branding.slot.faviconSvg.purpose',
        specId: 'admin.branding.slot.faviconSvg.spec',
      },
      {
        slot: 'faviconIco',
        labelId: 'admin.branding.slot.faviconIco.label',
        publicPath: '/favicon.ico',
        accept: '.ico',
        maxBytes: 100 * 1024,
        purposeId: 'admin.branding.slot.faviconIco.purpose',
        specId: 'admin.branding.slot.faviconIco.spec',
      },
      {
        slot: 'appleTouchIcon',
        labelId: 'admin.branding.slot.appleTouchIcon.label',
        publicPath: '/apple-touch-icon.png',
        accept: '.png',
        maxBytes: 200 * 1024,
        purposeId: 'admin.branding.slot.appleTouchIcon.purpose',
        specId: 'admin.branding.slot.appleTouchIcon.spec',
      },
      {
        slot: 'icon192',
        labelId: 'admin.branding.slot.icon192.label',
        publicPath: '/images/icon-192.png',
        accept: '.png',
        maxBytes: 100 * 1024,
        purposeId: 'admin.branding.slot.icon192.purpose',
        specId: 'admin.branding.slot.icon192.spec',
      },
      {
        slot: 'icon512',
        labelId: 'admin.branding.slot.icon512.label',
        publicPath: '/images/icon-512.png',
        accept: '.png',
        maxBytes: 300 * 1024,
        purposeId: 'admin.branding.slot.icon512.purpose',
        specId: 'admin.branding.slot.icon512.spec',
      },
    ],
  },
  {
    titleId: 'admin.branding.group.logo.title',
    descriptionId: 'admin.branding.group.logo.description',
    slots: [
      {
        slot: 'logoSvg',
        labelId: 'admin.branding.slot.logoSvg.label',
        publicPath: '/logo.svg',
        accept: '.svg',
        maxBytes: 100 * 1024,
        purposeId: 'admin.branding.slot.logoSvg.purpose',
        specId: 'admin.branding.slot.logoSvg.spec',
      },
      {
        slot: 'logoDarkSvg',
        labelId: 'admin.branding.slot.logoDarkSvg.label',
        publicPath: '/logo-dark.svg',
        accept: '.svg',
        maxBytes: 100 * 1024,
        purposeId: 'admin.branding.slot.logoDarkSvg.purpose',
        specId: 'admin.branding.slot.logoDarkSvg.spec',
        darkPreview: true,
      },
      {
        slot: 'logoLargeSvg',
        labelId: 'admin.branding.slot.logoLargeSvg.label',
        publicPath: '/logo-large.svg',
        accept: '.svg',
        maxBytes: 200 * 1024,
        purposeId: 'admin.branding.slot.logoLargeSvg.purpose',
        specId: 'admin.branding.slot.logoLargeSvg.spec',
      },
      {
        slot: 'logoLargeDarkSvg',
        labelId: 'admin.branding.slot.logoLargeDarkSvg.label',
        publicPath: '/logo-large-dark.svg',
        accept: '.svg',
        maxBytes: 200 * 1024,
        purposeId: 'admin.branding.slot.logoLargeDarkSvg.purpose',
        specId: 'admin.branding.slot.logoLargeDarkSvg.spec',
        darkPreview: true,
      },
    ],
  },
  {
    titleId: 'admin.branding.group.social.title',
    descriptionId: 'admin.branding.group.social.description',
    slots: [
      {
        slot: 'openGraph',
        labelId: 'admin.branding.slot.openGraph.label',
        publicPath: '/images/open-graph.png',
        accept: '.png',
        maxBytes: 600 * 1024,
        purposeId: 'admin.branding.slot.openGraph.purpose',
        specId: 'admin.branding.slot.openGraph.spec',
      },
      {
        slot: 'blogPoster',
        labelId: 'admin.branding.slot.blogPoster.label',
        publicPath: '/images/blog-poster.png',
        accept: '.png',
        maxBytes: 600 * 1024,
        purposeId: 'admin.branding.slot.blogPoster.purpose',
        specId: 'admin.branding.slot.blogPoster.spec',
      },
      {
        slot: 'blogPosterDark',
        labelId: 'admin.branding.slot.blogPosterDark.label',
        publicPath: '/images/blog-poster-dark.png',
        accept: '.png',
        maxBytes: 600 * 1024,
        purposeId: 'admin.branding.slot.blogPosterDark.purpose',
        specId: 'admin.branding.slot.blogPosterDark.spec',
        darkPreview: true,
      },
    ],
  },
  {
    titleId: 'admin.branding.group.misc.title',
    descriptionId: 'admin.branding.group.misc.description',
    slots: [
      {
        slot: 'defaultAvatar',
        labelId: 'admin.branding.slot.defaultAvatar.label',
        publicPath: '/images/default-avatar.png',
        accept: '.png',
        maxBytes: 100 * 1024,
        purposeId: 'admin.branding.slot.defaultAvatar.purpose',
        specId: 'admin.branding.slot.defaultAvatar.spec',
      },
    ],
  },
]
