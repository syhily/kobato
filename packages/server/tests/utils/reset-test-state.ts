export async function resetProductState(): Promise<void> {
  const [
    { clearObservabilityRetentionQueue },
    { resetObservabilityRuntime },
    { resetObservabilityProbedVersion },
    { resetObservabilityAssetsCache },
    { clearNotificationWarningMemo },
    { wipeMemoryCache },
    { resetCacheCounterMemo },
    { clearSchedulerTaskStates },
    { clearRateLimits },
    { resetStorageBackends },
    { resetTraceFacade },
    { resetFrontendGate },
    { resetLogSink },
    { resetExportHealth },
    { clearCapturedLogs },
    { detachLifecycleProcessListeners },
    { resetStagedUploadTurns },
    { resetAnalyticsEngine },
  ] = await Promise.all([
    import('@kobato/server/domains/observability/retention'),
    import('@kobato/server/domains/observability/runtime-manager'),
    import('@kobato/server/domains/observability/connection'),
    import('@kobato/server/domains/observability/assets'),
    import('@kobato/server/domains/notifications/message'),
    import('@kobato/server/infra/cache/memory-store'),
    import('@kobato/server/infra/cache/registry'),
    import('@kobato/server/infra/job-registry'),
    import('@kobato/server/infra/rate-limit'),
    import('@kobato/server/infra/storage/registry'),
    import('@kobato/server/infra/trace/facade'),
    import('@kobato/server/infra/trace/frontend-gate'),
    import('@kobato/server/infra/logger/sink'),
    import('@kobato/server/infra/trace/export-health'),
    import('@kobato/server/infra/logger'),
    import('@kobato/server/infra/lifecycle'),
    import('@kobato/server/infra/uploads/staged-uploads'),
    import('@kobato/server/bootstrap/analytics-lifecycle'),
  ])

  wipeMemoryCache()
  resetCacheCounterMemo()
  clearRateLimits()
  resetStorageBackends()
  resetTraceFacade()
  resetFrontendGate()
  resetLogSink()
  resetExportHealth()
  clearCapturedLogs()
  detachLifecycleProcessListeners()
  resetStagedUploadTurns()
  clearObservabilityRetentionQueue()
  resetObservabilityRuntime()
  resetObservabilityProbedVersion()
  resetObservabilityAssetsCache()
  clearNotificationWarningMemo()
  resetAnalyticsEngine()
  clearSchedulerTaskStates()
}
