import { thumbHashToDataURL } from '@kobato/api/floor/assets/thumbhash'
import { useSyncExternalStore } from 'react'

const thumbhashUrlCache = new Map<string, string>()

export function useThumbhashBackground(thumbhash: string | undefined, loaded = false): string | undefined {
  return useSyncExternalStore(
    emptySubscribe,
    () => buildThumbhashUrl(thumbhash, loaded),
    () => undefined,
  )
}

function emptySubscribe(): () => void {
  return () => undefined
}

function buildThumbhashUrl(thumbhash: string | undefined, loaded: boolean): string | undefined {
  if (loaded || thumbhash === undefined) {
    return undefined
  }

  const cached = thumbhashUrlCache.get(thumbhash)
  if (cached !== undefined) {
    return cached
  }

  try {
    const dataUrl = thumbHashToDataURL(base64ToBytes(thumbhash))
    thumbhashUrlCache.set(thumbhash, dataUrl)
    return dataUrl
  } catch {
    return undefined
  }
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}
