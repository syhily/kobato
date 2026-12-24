import { hasAtLeast } from '@kobato/api/floor/auth/roles'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { useTheme } from '@kobato/sdk/document/ThemeProvider'
import { Switch } from '@kobato/sdk/document/ui/switch'
import { MoonIcon, SettingsIcon, SunIcon } from 'lucide-react'

import type { AdminShellProps } from '@/ui/shell/AdminShell'

import { SidebarMenuItem } from '@/ui/design/components/sidebar'
import { NavMenuItem } from '@/ui/shell/NavMenuItem'

interface NavSettingsProps {
  role: AdminShellProps['currentUser']['role']
}

export function NavSettings({ role }: NavSettingsProps) {
  const { t } = useI18n()
  if (!hasAtLeast(role, 'admin')) {
    return null
  }

  return (
    <>
      <NavMenuItem>
        <NavMenuItem.Link to="/admin/settings" activeMatch="subpath">
          <SettingsIcon />
          <NavMenuItem.Label>{t('meta.title.admin.settings')}</NavMenuItem.Label>
        </NavMenuItem.Link>
      </NavMenuItem>
      <ThemeToggleItem />
    </>
  )
}

function ThemeToggleItem() {
  const { t } = useI18n()
  const { resolvedTheme, setTheme } = useTheme()
  const isDark = resolvedTheme === 'dark'

  return (
    <SidebarMenuItem>
      <button
        type="button"
        className="flex h-sidebar-item w-full cursor-pointer items-center gap-3 overflow-hidden rounded-xl px-3 py-2 pl-4 text-left text-md font-medium text-sidebar-foreground transition-all hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:shadow-focus focus-visible:outline-none"
        onClick={() => setTheme(isDark ? 'light' : 'dark')}
      >
        {isDark ? <SunIcon className="size-4 shrink-0" /> : <MoonIcon className="size-4 shrink-0" />}
        <span className="flex-1 truncate">{isDark ? t('admin.shell.theme.light') : t('admin.shell.theme.dark')}</span>
        <span className="pointer-events-none ml-auto">
          <Switch aria-hidden readOnly tabIndex={-1} size="sm" checked={isDark} />
        </span>
      </button>
    </SidebarMenuItem>
  )
}
