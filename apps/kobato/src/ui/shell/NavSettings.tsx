import { hasAtLeast } from '@kobato/api/floor/auth/roles'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { useTheme } from '@kobato/sdk/document/ThemeProvider'
import { Switch } from '@kobato/sdk/document/ui/switch'
import { MoonIcon, SettingsIcon, SunIcon } from 'lucide-react'

import type { AdminShellProps } from '@/ui/shell/AdminShell'

import { SidebarMenuButton, SidebarMenuItem } from '@/ui/design/components/sidebar'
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
      <SidebarMenuButton type="button" onClick={() => setTheme(isDark ? 'light' : 'dark')}>
        {isDark ? <SunIcon /> : <MoonIcon />}
        <span className="flex-1 truncate">{isDark ? t('admin.shell.theme.light') : t('admin.shell.theme.dark')}</span>
        <span className="pointer-events-none ml-auto">
          <Switch aria-hidden readOnly tabIndex={-1} size="sm" checked={isDark} />
        </span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}
