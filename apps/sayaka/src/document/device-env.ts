import type { DeviceEnvBeacon } from '@kobato/api/contracts/public/analytics'

import { isRecord } from '@kobato/api/floor/utils/type-guards'

export type DeviceEnvStaticFields = Pick<
  DeviceEnvBeacon,
  | 'screenW'
  | 'screenH'
  | 'availW'
  | 'availH'
  | 'colorDepth'
  | 'touchPoints'
  | 'pointer'
  | 'hover'
  | 'locale'
  | 'timezone'
  | 'hardwareConcurrency'
  | 'deviceMemory'
>

export type DeviceEnvDynamicFields = Pick<
  DeviceEnvBeacon,
  | 'viewportW'
  | 'viewportH'
  | 'dpr'
  | 'colorScheme'
  | 'reducedMotion'
  | 'netEffectiveType'
  | 'netDownlink'
  | 'netRtt'
  | 'netSaveData'
>

interface NavigatorConnectionLike {
  effectiveType?: unknown
  downlink?: unknown
  rtt?: unknown
  saveData?: unknown
}

function readDeviceMemory(nav: Navigator): number | undefined {
  const value: unknown = Reflect.get(nav, 'deviceMemory')
  return finiteOrUndefined(value)
}

function readConnection(nav: Navigator): NavigatorConnectionLike | undefined {
  const raw: unknown = Reflect.get(nav, 'connection')
  return isRecord(raw) ? raw : undefined
}

const isEffectiveType = (value: unknown): value is NonNullable<DeviceEnvDynamicFields['netEffectiveType']> =>
  value === 'slow-2g' || value === '2g' || value === '3g' || value === '4g'

function finiteOrUndefined(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

function mediaMatches(query: string): boolean | undefined {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return undefined
  }
  try {
    return window.matchMedia(query).matches
  } catch {
    return undefined
  }
}

function hasBrowserGlobals(): boolean {
  return typeof window !== 'undefined' && typeof navigator !== 'undefined'
}

function definedOnly<T extends Record<string, unknown>>(fields: T): T {
  for (const key of Object.keys(fields)) {
    if (fields[key] === undefined) {
      Reflect.deleteProperty(fields, key)
    }
  }
  return fields
}

export function collectStaticEnv(): DeviceEnvStaticFields {
  if (!hasBrowserGlobals()) {
    return {}
  }
  const nav = globalThis.navigator
  const screen = window.screen

  const pointer =
    mediaMatches('(pointer: coarse)') === true
      ? 'coarse'
      : mediaMatches('(pointer: fine)') === true
        ? 'fine'
        : undefined
  const hover =
    mediaMatches('(hover: hover)') === true ? 'hover' : mediaMatches('(hover: none)') === true ? 'none' : undefined

  let timezone: string | undefined
  try {
    timezone = nonEmptyString(Intl.DateTimeFormat().resolvedOptions().timeZone)
  } catch {
    timezone = undefined
  }

  return definedOnly({
    screenW: finiteOrUndefined(screen?.width),
    screenH: finiteOrUndefined(screen?.height),
    availW: finiteOrUndefined(screen?.availWidth),
    availH: finiteOrUndefined(screen?.availHeight),
    colorDepth: finiteOrUndefined(screen?.colorDepth),
    touchPoints: finiteOrUndefined(nav.maxTouchPoints),
    pointer,
    hover,
    locale: nonEmptyString(nav.language),
    timezone,
    hardwareConcurrency: finiteOrUndefined(nav.hardwareConcurrency),
    deviceMemory: readDeviceMemory(nav),
  })
}

export function collectDynamicEnv(): DeviceEnvDynamicFields {
  if (!hasBrowserGlobals()) {
    return {}
  }
  const connection = readConnection(navigator)

  const effectiveType = connection?.effectiveType
  const netEffectiveType = isEffectiveType(effectiveType) ? effectiveType : undefined

  return definedOnly({
    viewportW: finiteOrUndefined(window.innerWidth),
    viewportH: finiteOrUndefined(window.innerHeight),
    dpr: finiteOrUndefined(window.devicePixelRatio),
    colorScheme:
      mediaMatches('(prefers-color-scheme: dark)') === true
        ? 'dark'
        : mediaMatches('(prefers-color-scheme: light)') === true
          ? 'light'
          : undefined,
    reducedMotion: mediaMatches('(prefers-reduced-motion: reduce)'),
    netEffectiveType,
    netDownlink: finiteOrUndefined(connection?.downlink),
    netRtt: finiteOrUndefined(connection?.rtt),
    netSaveData: typeof connection?.saveData === 'boolean' ? connection.saveData : undefined,
  })
}

export function buildDeviceEnvBeacon(eventId: string, includeStatic: boolean): DeviceEnvBeacon {
  return {
    eventId,
    hasStatic: includeStatic,
    ...collectDynamicEnv(),
    ...(includeStatic ? collectStaticEnv() : {}),
  }
}
