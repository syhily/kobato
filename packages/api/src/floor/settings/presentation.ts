import type { SocialNetwork } from '@kobato/api/floor/settings/socials'
import type {
  BrandingObjectRef,
  ContentSettings,
  SidebarSettings,
  SidebarWidgetType,
} from '@kobato/api/floor/settings/types'

import z from 'zod'

export function getSidebarWidgetCount(
  settings: SidebarSettings,
  type: 'recentPosts' | 'recentComments' | 'randomTags',
): number {
  const widget = settings.sidebar.widgets.find((w) => w.type === type)
  if (!widget?.enabled) {
    return 0
  }
  return widget.count ?? 0
}

export function isSidebarWidgetEnabled(settings: SidebarSettings, type: SidebarWidgetType): boolean {
  return settings.sidebar.widgets.some((w) => w.type === type && w.enabled)
}

export function extractXHandle(socials: Array<{ network: SocialNetwork; link: string }>): string | undefined {
  const x = socials.find((s) => s.network === 'x')
  if (!x?.link) {
    return undefined
  }
  try {
    const url = new URL(x.link)
    const handle = url.pathname.replace(/^\//, '')
    if (!handle) {
      return undefined
    }
    return handle.startsWith('@') ? handle : `@${handle}`
  } catch {
    return undefined
  }
}

export function brandingVersionSuffix(ref: BrandingObjectRef | undefined | null): string {
  const ms = ref?.updatedAt ? Date.parse(ref.updatedAt) : Number.NaN
  return Number.isFinite(ms) ? `?v=${ms}` : ''
}

export const DEFAULT_FOOTNOTES_SECTION_TITLE = '尾声礼记'

export function resolveFootnotesSectionTitle(content: ContentSettings): string {
  const title = content.footnotes?.sectionTitle?.trim()
  return title !== undefined && title.length > 0 ? title : DEFAULT_FOOTNOTES_SECTION_TITLE
}

export const THEME_COOKIE = 'kobato-blog-theme'
export const themePreferenceSchema = z.enum(['dark', 'light', 'system'])
export type ThemePreference = z.output<typeof themePreferenceSchema>

export type ResolvedTheme = 'dark' | 'light'

export function parseThemeCookie(cookie: string | null | undefined): ResolvedTheme | null {
  if (cookie === null || cookie === undefined) {
    return null
  }
  const value = new RegExp(`(?:^|;\\s*)${THEME_COOKIE}=([^;]*)`).exec(cookie)?.[1]
  return value === 'dark' || value === 'light' ? value : null
}
