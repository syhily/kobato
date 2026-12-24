import type {
  AssetsSettings,
  BlogSettingsBundle,
  ContentSettings,
  FontsSettings,
  NavigationSettings,
  SeoSettings,
  SidebarSettings,
  SiteIdentitySettings,
  SocialsSettings,
} from '@kobato/api/floor/settings/types'

import { createContext, type Context, type ReactNode, use } from 'react'

function makeCtx<T>(displayName: string): Context<T | undefined> {
  const ctx = createContext<T | undefined>(undefined)
  ctx.displayName = displayName
  return ctx
}

const SiteIdentityContext = makeCtx<SiteIdentitySettings>('siteIdentityContext')
const AssetsContext = makeCtx<AssetsSettings>('assetsContext')
const NavigationContext = makeCtx<NavigationSettings>('navigationContext')
const SocialsContext = makeCtx<SocialsSettings>('socialsContext')
const ContentContext = makeCtx<ContentSettings>('contentContext')
const SidebarContext = makeCtx<SidebarSettings>('sidebarContext')
const SeoContext = makeCtx<SeoSettings>('seoContext')
const FontsContext = makeCtx<FontsSettings>('fontsContext')

interface BlogSettingsProviderProps {
  value: BlogSettingsBundle | undefined
  children: ReactNode
}

export function BlogSettingsProvider({ value, children }: BlogSettingsProviderProps) {
  return (
    <SiteIdentityContext value={value?.siteIdentity ?? undefined}>
      <AssetsContext value={value?.assets ?? undefined}>
        <NavigationContext value={value?.navigation ?? undefined}>
          <SocialsContext value={value?.socials ?? undefined}>
            <ContentContext value={value?.content ?? undefined}>
              <SidebarContext value={value?.sidebar ?? undefined}>
                <SeoContext value={value?.seo ?? undefined}>
                  <FontsContext value={value?.fonts ?? undefined}>{children}</FontsContext>
                </SeoContext>
              </SidebarContext>
            </ContentContext>
          </SocialsContext>
        </NavigationContext>
      </AssetsContext>
    </SiteIdentityContext>
  )
}

function useSection<T>(name: string, context: Context<T | undefined>): T {
  const slice = use(context)
  if (slice === undefined || slice === null) {
    throw new Error(`${name}: no <BlogSettingsProvider> in scope, or the settings section hasn't been seeded yet.`)
  }
  return slice
}

function useSectionOptional<T>(context: Context<T | undefined>): T | undefined {
  const slice = use(context)
  return slice ?? undefined
}

export function useSiteIdentity(): SiteIdentitySettings {
  return useSection('useSiteIdentity', SiteIdentityContext)
}

export function useAssetsSettings(): AssetsSettings {
  return useSection('useAssetsSettings', AssetsContext)
}
export function useAssetsSettingsOptional(): AssetsSettings | undefined {
  return useSectionOptional(AssetsContext)
}

export function useNavigationSettings(): NavigationSettings {
  return useSection('useNavigationSettings', NavigationContext)
}

export function useSocialsSettings(): SocialsSettings {
  return useSection('useSocialsSettings', SocialsContext)
}

export function useContentSettings(): ContentSettings {
  return useSection('useContentSettings', ContentContext)
}

export function useSidebarSettings(): SidebarSettings {
  return useSection('useSidebarSettings', SidebarContext)
}

export function useSeoSettingsOptional(): SeoSettings | undefined {
  return useSectionOptional(SeoContext)
}

export function useFontsSettings(): FontsSettings {
  return useSection('useFontsSettings', FontsContext)
}
export function useFontsSettingsOptional(): FontsSettings | undefined {
  return useSectionOptional(FontsContext)
}
