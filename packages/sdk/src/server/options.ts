export interface HonoLayerLogger {
  error(message: string, context?: Record<string, unknown>): void
}

export interface KobatoHonoOptions {
  kobatoOrigin: string
  kobatoRpcUrl: string
  requestTimeoutMs: number
  trustedProxies: readonly string[]
  getLogger: (scope: string) => HonoLayerLogger
}
