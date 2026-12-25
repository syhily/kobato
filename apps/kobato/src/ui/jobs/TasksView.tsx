import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Skeleton } from '@kobato/sdk/document/ui/skeleton'
import { useQuery } from '@tanstack/react-query'

import { AdminListPage } from '@/ui/design/components/list/AdminListPage'
import { GROUP_META, GROUP_ORDER, TASK_CAPABILITIES } from '@/ui/jobs/meta'
import { TaskCard } from '@/ui/jobs/TaskCard'

function TasksSkeleton() {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="h-48">
        <Skeleton className="size-full" />
      </div>
      <div className="h-48">
        <Skeleton className="size-full" />
      </div>
      <div className="h-48">
        <Skeleton className="size-full" />
      </div>
      <div className="h-48">
        <Skeleton className="size-full" />
      </div>
    </div>
  )
}

export function TasksView() {
  const { t } = useI18n()
  const jobsQuery = useQuery(orpcQuery.admin.jobs.list.queryOptions({ refetchInterval: 10_000 }))
  const data = jobsQuery.data

  return (
    <AdminListPage>
      <AdminListPage.Header title={t('admin.tasks.title')} description={t('admin.tasks.description')} />

      {jobsQuery.isLoading ? (
        <TasksSkeleton />
      ) : jobsQuery.error !== null || data === undefined ? (
        <p className="text-sm text-destructive">{t('admin.tasks.loadFailed')}</p>
      ) : (
        GROUP_ORDER.map((group) => {
          const tasks = data.tasks.filter((task) => task.group === group)
          if (tasks.length === 0) {
            return null
          }
          return (
            <section key={group} className="flex flex-col gap-4">
              <div>
                <h2 className="text-base font-semibold">{t(GROUP_META[group].labelId)}</h2>
                <p className="text-sm text-muted-foreground">{t(GROUP_META[group].descriptionId)}</p>
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                {tasks.map((task) => (
                  <TaskCard
                    key={task.taskKey}
                    task={task}
                    migration={TASK_CAPABILITIES[task.taskKey].usesMigrationStatus ? data.storageMigration : undefined}
                  />
                ))}
              </div>
            </section>
          )
        })
      )}
    </AdminListPage>
  )
}
