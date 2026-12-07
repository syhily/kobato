import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsBundle } from '@kobato/api/floor/settings/types'
import type { ReactNode } from 'react'

import { useMediaQuery } from '@kobato/sdk/cards/use-media-query'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Children, Fragment, useCallback, useEffect, useMemo, useRef } from 'react'

import { NAV_GROUP_LABEL_KEYS } from '@/ui/settings/display'
import { SECTION_SCREENS, sectionNavItems, type SectionIcon } from '@/ui/settings/section-registry'
import { SettingsFlushProvider, useSettingsFlushContext } from '@/ui/settings/shell/SettingsFlushProvider'
import { SettingsCloseButton } from '@/ui/settings/shell/SettingsHeader'
import { SettingsMobileBar } from '@/ui/settings/shell/SettingsMobileBar'
import { SettingsNav } from '@/ui/settings/shell/SettingsNav'
import { SettingsPanel } from '@/ui/settings/shell/SettingsPanel'
import { SettingsSearchInput } from '@/ui/settings/shell/SettingsSearchInput'
import { ScrollSpyProvider, useScrollSpy } from '@/ui/settings/shell/use-settings-scroll-spy'
import { SettingsSearchProvider, useSettingsSearchContext } from '@/ui/settings/shell/use-settings-search'

const MOBILE_QUERY = '(max-width: 1023px)'

function SectionWrapper({
  id,
  title,
  icon: Icon,
  children,
}: {
  id: string
  title: string
  icon: SectionIcon
  children: ReactNode
}) {
  const { ref } = useScrollSpy(id)
  const { flushSection } = useSettingsFlushContext()
  const hasBeenVisibleRef = useRef(false)

  useEffect(() => {
    const fragment = ref.current
    if (!fragment) {
      return
    }
    const root = document.getElementById('settings-content-scroller')
    const intersecting = new Set<Element>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            intersecting.add(entry.target)
          } else {
            intersecting.delete(entry.target)
          }
        }
        if (intersecting.size > 0) {
          hasBeenVisibleRef.current = true
        } else if (hasBeenVisibleRef.current) {
          flushSection(id)
        }
      },
      { root, threshold: 0 },
    )
    fragment.observeUsing(observer)
    return () => observer.disconnect()
  }, [id, flushSection, ref])

  return (
    <Fragment ref={ref}>
      <h3 className="flex items-center gap-2 font-semibold text-foreground">
        <Icon className="size-4" />
        {title}
      </h3>
      <div className="flex flex-col gap-5">{children}</div>
    </Fragment>
  )
}

interface SettingsGroupProps {
  title: string
  children: ReactNode
}

function SettingsGroup({ title, children }: SettingsGroupProps) {
  const visibleCount = Children.toArray(children).filter(Boolean).length
  if (!visibleCount) {
    return null
  }

  return (
    <div>
      <h2 className="text-3xl font-bold tracking-tight">{title}</h2>
      <div className="mt-10 flex flex-col gap-6">{children}</div>
    </div>
  )
}

interface SettingsWorkspaceProps {
  bundle: SettingsBundle
  timeZones: readonly string[]
  masks: SecretMasks
  onClose: () => void
}

function SettingsPageInner({ bundle, timeZones, masks, onClose }: SettingsWorkspaceProps) {
  const { t } = useI18n()
  const settings = bundle
  const tz = timeZones
  const { checkVisible, filter } = useSettingsSearchContext()
  const { flushAll } = useSettingsFlushContext()
  const isMobile = useMediaQuery(MOBILE_QUERY)

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return
      }

      const openModal = document.querySelector(
        '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], #modal-backdrop',
      )
      if (openModal) {
        return
      }

      const active = document.activeElement
      if (
        active instanceof HTMLElement &&
        (active.nodeName === 'INPUT' || active.nodeName === 'TEXTAREA' || active.isContentEditable)
      ) {
        return
      }

      flushAll()
      onClose()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose, flushAll])

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushAll()
      }
    }
    const onPageHide = () => flushAll()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [flushAll])

  const navItems = useMemo(() => sectionNavItems(t), [t])

  const isSectionVisible = useCallback(
    (id: string) => {
      if (!isMobile || !filter) {
        return true
      }
      const item = navItems.find((nav) => nav.id === id)
      if (!item) {
        return true
      }
      return checkVisible(item.keywords)
    },
    [isMobile, filter, checkVisible, navItems],
  )

  return (
    <SettingsPanel>
      <SettingsCloseButton />
      <SettingsMobileBar />

      <aside className="hidden flex-1 basis-80 flex-col bg-muted/30 lg:flex">
        <div id="settings-nav-scroller" className="relative flex-1 overflow-y-auto p-8 lg:py-0">
          <div className="ml-auto flex w-full flex-col lg:max-w-60">
            <SettingsSearchInput />
            <div className="pb-6">
              <SettingsNav items={navItems} />
            </div>
          </div>
        </div>
      </aside>

      <main
        id="settings-content-scroller"
        className="relative h-full flex-1 overflow-y-auto bg-background pt-12 lg:basis-200"
      >
        <div className="px-8 pt-16 pb-editor-pad-bottom lg:max-w-190 lg:px-14 lg:pt-0">
          <div className="flex flex-col gap-16">
            {(['site', 'content', 'service', 'system'] as const).map((group) => (
              <SettingsGroup key={group} title={t(NAV_GROUP_LABEL_KEYS[group])}>
                {Object.entries(SECTION_SCREENS)
                  .filter(([, screen]) => screen.group === group)
                  .map(([id, screen]) =>
                    isSectionVisible(id) ? (
                      <SectionWrapper key={id} id={id} title={t(screen.labelId)} icon={screen.icon}>
                        {screen.render(settings, tz, masks)}
                      </SectionWrapper>
                    ) : null,
                  )}
              </SettingsGroup>
            ))}
          </div>
        </div>
      </main>
    </SettingsPanel>
  )
}

export function SettingsWorkspace({ bundle, timeZones, masks, onClose }: SettingsWorkspaceProps) {
  return (
    <SettingsFlushProvider>
      <ScrollSpyProvider>
        <SettingsSearchProvider>
          <SettingsPageInner bundle={bundle} timeZones={timeZones} masks={masks} onClose={onClose} />
        </SettingsSearchProvider>
      </ScrollSpyProvider>
    </SettingsFlushProvider>
  )
}
