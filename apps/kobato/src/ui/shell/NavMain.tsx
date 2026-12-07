import { hasAtLeast } from '@kobato/api/floor/auth/roles'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { ChartLineIcon, ExternalLinkIcon, HomeIcon } from 'lucide-react'

import type { AdminShellProps } from '@/ui/shell/AdminShell'

import { SidebarGroup, SidebarGroupContent, SidebarMenu } from '@/ui/design/components/sidebar'
import { NavMenuItem } from '@/ui/shell/NavMenuItem'

interface NavMainProps {
  role: AdminShellProps['currentUser']['role']
}

export function NavMain({ role }: NavMainProps) {
  const { t } = useI18n()
  if (!role) {
    return null
  }

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          <NavMenuItem>
            <NavMenuItem.Link to="/admin" end>
              <HomeIcon />
              <NavMenuItem.Label>{t('admin.shell.nav.dashboard')}</NavMenuItem.Label>
            </NavMenuItem.Link>
          </NavMenuItem>

          {hasAtLeast(role, 'admin') && (
            <NavMenuItem>
              <NavMenuItem.Link to="/admin/analytics" activeMatch="subpath">
                <ChartLineIcon />
                <NavMenuItem.Label>{t('meta.title.admin.analytics')}</NavMenuItem.Label>
              </NavMenuItem.Link>
            </NavMenuItem>
          )}

          <NavMenuItem>
            <NavMenuItem.Link
              to="/"
              target="_blank"
              rel="noopener noreferrer"
              isActive={false}
              aria-label={t('admin.shell.nav.viewSiteAria')}
            >
              <ExternalLinkIcon />
              <NavMenuItem.Label>{t('admin.shell.nav.viewSite')}</NavMenuItem.Label>
            </NavMenuItem.Link>
          </NavMenuItem>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
