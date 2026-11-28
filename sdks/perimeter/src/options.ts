export interface PerimeterLogger {
  error(message: string, context?: Record<string, unknown>): void
}

export interface KobatoPerimeterOptions {
  kobatoOrigin: string
  kobatoRpcUrl: string
  requestTimeoutMs: number
  trustedProxies: readonly string[]
  getLogger: (scope: string) => PerimeterLogger
}
