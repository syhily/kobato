const TELEMETRY_EXCLUDED_RPC_PATH_LIST = [
  '/rpc/admin/analytics/events',
  '/rpc/public/analytics/recordDeviceEnv',
  '/rpc/public/observability/rumIntake',
  '/rpc/public/observability/rumStatus',
] as const

export const TELEMETRY_EXCLUDED_RPC_PATHS: ReadonlySet<string> = new Set(TELEMETRY_EXCLUDED_RPC_PATH_LIST)

export const SELF_TELEMETRY_PATHS: ReadonlySet<string> = new Set(['/health', '/ready', ...TELEMETRY_EXCLUDED_RPC_PATHS])

export function isSelfTelemetryPath(path: string): boolean {
  return SELF_TELEMETRY_PATHS.has(path)
}
