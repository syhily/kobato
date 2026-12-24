import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import type { RouteHandle } from '@/root'

import { TasksView } from '@/ui/jobs/TasksView'

export const meta = titleMeta('meta.title.admin.tasks')

export const handle: RouteHandle = { minRole: 'admin' }

export default function WpAdminTasksRoute() {
  return <TasksView />
}
