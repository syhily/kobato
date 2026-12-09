import process from 'node:process'
import { setTimeout } from 'node:timers/promises'

const MIB_BYTES = 1024 * 1024
const SETTLE_ROUNDS = 3
const SETTLE_MS = 50
const SAMPLE_MS = 2
const MINOR_GC_MS = 5
const FULL_GC_MS = 100

export function ensureGcExposed(): NodeJS.GCFunction {
  const collect = globalThis.gc
  if (typeof collect !== 'function') {
    throw new TypeError(
      'globalThis.gc is not a function; memory specs must run in a project that forks workers with --expose-gc (server-memory-it)',
    )
  }
  return collect
}

function liveBytesOf(usage: NodeJS.MemoryUsage): number {
  return usage.heapUsed + usage.external
}

export interface SettledBaseline {
  liveBytes: number
  rssBytes: number
}

export async function settledBaseline(): Promise<SettledBaseline> {
  const collect = ensureGcExposed()
  for (let index = 0; index < SETTLE_ROUNDS; index += 1) {
    await setTimeout(SETTLE_MS)
    collect()
  }
  const usage = process.memoryUsage()
  return { liveBytes: liveBytesOf(usage), rssBytes: usage.rss }
}

export interface SampledRun<T> {
  result: T
  baselineUsage: NodeJS.MemoryUsage
  peakLive: number
  peakRss: number
  wallMs: number
  endUsage: NodeJS.MemoryUsage
}

let forcedGcMode: 'minor' | 'full' | undefined

export async function peakMemoryWhile<T>(
  run: () => Promise<T>,
  options: { intervalMs?: number } = {},
): Promise<SampledRun<T>> {
  const collect = ensureGcExposed()
  if (forcedGcMode === undefined) {
    try {
      collect({ type: 'minor' })
      forcedGcMode = 'minor'
    } catch {
      forcedGcMode = 'full'
      writeLine('memory probe: gc({ type: "minor" }) threw; falling back to full gc every 100ms')
    }
  }
  const minor = forcedGcMode === 'minor'
  const forceGc = minor ? () => collect({ type: 'minor' }) : () => collect()
  const gcEveryMs = minor ? MINOR_GC_MS : FULL_GC_MS
  const startedAt = performance.now()
  const baselineUsage = process.memoryUsage()
  let peakLive = liveBytesOf(baselineUsage)
  let peakRss = baselineUsage.rss
  let lastGcAt = startedAt
  const sampler = setInterval(() => {
    const usage = process.memoryUsage()
    peakLive = Math.max(peakLive, liveBytesOf(usage))
    peakRss = Math.max(peakRss, usage.rss)
    const now = performance.now()
    if (now - lastGcAt >= gcEveryMs) {
      lastGcAt = now
      forceGc()
    }
  }, options.intervalMs ?? SAMPLE_MS)
  try {
    const result = await run()
    const endUsage = process.memoryUsage()
    peakLive = Math.max(peakLive, liveBytesOf(endUsage))
    peakRss = Math.max(peakRss, endUsage.rss)
    return {
      result,
      baselineUsage,
      peakLive,
      peakRss,
      wallMs: performance.now() - startedAt,
      endUsage,
    }
  } finally {
    clearInterval(sampler)
  }
}

export interface MemoryMeasurement {
  kind: string
  phase: string
  fileBytes: number
  baseline: SettledBaseline
  peakLive: number
  peakRss: number
  wallMs?: number
}

export function mib(bytes: number): string {
  return `${(bytes / MIB_BYTES).toFixed(1)}MiB`
}

export function memoryLine(measurement: MemoryMeasurement): string {
  const extraLive = measurement.peakLive - measurement.baseline.liveBytes
  const extraRss = measurement.peakRss - measurement.baseline.rssBytes
  const fields = [
    `kind=${measurement.kind}`,
    `phase=${measurement.phase}`,
    `file=${mib(measurement.fileBytes)}`,
    `baseline=${mib(measurement.baseline.liveBytes)}`,
    `peak=${mib(measurement.peakLive)}`,
    `live=${mib(extraLive)}`,
    `rssBaseline=${mib(measurement.baseline.rssBytes)}`,
    `rssPeak=${mib(measurement.peakRss)}`,
    `rssExtra=${mib(extraRss)}`,
  ]
  if (measurement.wallMs !== undefined) {
    fields.push(`wall=${measurement.wallMs.toFixed(0)}ms`)
  }
  fields.push(`pid=${process.pid}`)
  return fields.join(' ')
}

export function writeLine(text: string): void {
  process.stdout.write(`${text}\n`)
}
