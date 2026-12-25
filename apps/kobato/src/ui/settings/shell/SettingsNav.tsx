import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'

import type { SettingsNavGroup } from '@/ui/settings/display'
import type { SectionNavItem } from '@/ui/settings/section-registry'

import { NAV_GROUP_LABEL_KEYS } from '@/ui/settings/display'
import { useScrollSpyContext, useScrollSpyNav } from '@/ui/settings/shell/use-settings-scroll-spy'
import { useSettingsSearch } from '@/ui/settings/shell/use-settings-search'

function SettingsNavItem({ id, label, icon: Icon, keywords }: SectionNavItem) {
  const { ref, props } = useScrollSpyNav(id)
  const { currentSection, scrollToSection } = useScrollSpyContext()
  const { checkVisible } = useSettingsSearch()
  const isCurrent = currentSection === id
  const isVisible = checkVisible(keywords)

  if (!isVisible) {
    return null
  }

  return (
    <li>
      <button
        ref={(node) => {
          ref.current = node
        }}
        type="button"
        onClick={() => scrollToSection(id)}
        className={cn(
          'mt-px flex h-9 w-full cursor-pointer items-center rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors',
          'focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:outline-hidden',
          isCurrent ? 'bg-foreground/10 text-foreground' : 'text-foreground/70 hover:bg-foreground/5',
        )}
        {...props}
      >
        <Icon className="mr-1.75 size-4 shrink-0" />
        <span className="truncate">{label}</span>
      </button>
    </li>
  )
}

interface NavGroupProps {
  group: SettingsNavGroup
  items: SectionNavItem[]
}

function NavGroup({ group, items }: NavGroupProps) {
  const { checkVisible } = useSettingsSearch()
  const { t } = useI18n()
  const visibleItems = items.filter((item) => checkVisible(item.keywords))

  if (!visibleItems.length) {
    return null
  }

  return (
    <>
      <h2 className="mb-4 ml-2 text-base font-semibold tracking-normal text-foreground">
        {t(NAV_GROUP_LABEL_KEYS[group])}
      </h2>
      <ul className="-mt-1 mb-7">
        {visibleItems.map((item) => (
          <SettingsNavItem key={item.id} {...item} />
        ))}
      </ul>
      <hr className="mx-2 mb-7 border-border" />
    </>
  )
}

interface SettingsNavProps {
  items: SectionNavItem[]
}

export function SettingsNav({ items }: SettingsNavProps) {
  const { t } = useI18n()
  const { noResult } = useSettingsSearch()

  const groups = items.reduce<Record<SettingsNavGroup, SectionNavItem[]>>(
    (acc, item) => {
      if (!acc[item.group]) {
        acc[item.group] = []
      }
      acc[item.group].push(item)
      return acc
    },
    { site: [], content: [], service: [], system: [] },
  )

  const groupOrder: SettingsNavGroup[] = ['site', 'content', 'service', 'system']

  return (
    <>
      {noResult && <div className="px-3 py-2 text-sm text-muted-foreground">{t('admin.settings.shell.noResults')}</div>}
      {groupOrder.map((group) =>
        groups[group]?.length ? <NavGroup key={group} group={group} items={groups[group]} /> : null,
      )}
    </>
  )
}
