import type { TaskKey } from '@kobato/api/contracts/admin/jobs'

import { getActiveRuntime, requireActiveRuntime } from '@kobato/server/infra/active-runtime'

export function stopAllScheduledJobs(): void {
  getActiveRuntime()?.jobs.stopAll()
}

export function startAllRegisteredJobs(): void {
  requireActiveRuntime().jobs.startAll()
}

export function getSchedulerTaskState(taskKey: string) {
  return getActiveRuntime()?.jobs.taskState(taskKey) ?? null
}

export function clearSchedulerTaskStates(): void {
  getActiveRuntime()?.jobs.clearTaskStates()
}

export function listRegisteredJobs(): { name: string; taskKey: TaskKey | undefined }[] {
  return getActiveRuntime()?.jobs.list() ?? []
}
