import { parseStorageJson } from '@kobato/api/floor/utils/storage-json'
import { optionalVerbatimStringSchema, verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { useMemo, useSyncExternalStore } from 'react'
import z from 'zod'

export interface CommentGuestProfile {
  name: string
  email: string
  link?: string
  avatar?: string
}

export const GUEST_PROFILE_STORAGE_KEY = 'comment-guest-profile'

const commentGuestProfileSchema = z.looseObject({
  name: verbatimStringSchema,
  email: verbatimStringSchema,
  link: optionalVerbatimStringSchema,
  avatar: optionalVerbatimStringSchema,
})

export function parseGuestProfile(raw: string | null): CommentGuestProfile | null {
  return parseStorageJson(raw, commentGuestProfileSchema)
}

function safeLocalStorage(): Storage | null {
  if (typeof window === 'undefined') {
    return null
  }
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export class GuestProfileStore {
  private cachedRaw: string | null | undefined
  private cachedProfile: CommentGuestProfile | null = null
  private readonly listeners = new Set<() => void>()

  constructor(private readonly storage: Storage | null) {}

  getSnapshot = (): CommentGuestProfile | null => {
    let raw: string | null = null
    try {
      raw = this.storage?.getItem(GUEST_PROFILE_STORAGE_KEY) ?? null
    } catch {
      raw = null
    }
    if (raw !== this.cachedRaw) {
      this.cachedRaw = raw
      this.cachedProfile = parseGuestProfile(raw)
    }
    return this.cachedProfile
  }

  getServerSnapshot = (): CommentGuestProfile | null => {
    return null
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === GUEST_PROFILE_STORAGE_KEY) {
        listener()
      }
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('storage', onStorage)
    }
    return () => {
      this.listeners.delete(listener)
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('storage', onStorage)
      }
    }
  }

  save = (profile: CommentGuestProfile): void => {
    try {
      this.storage?.setItem(GUEST_PROFILE_STORAGE_KEY, JSON.stringify(profile))
    } catch {}
    this.emitChange()
  }

  clear = (): void => {
    try {
      this.storage?.removeItem(GUEST_PROFILE_STORAGE_KEY)
    } catch {}
    this.emitChange()
  }

  private emitChange(): void {
    for (const listener of this.listeners) {
      listener()
    }
  }
}

export function readProfile(): CommentGuestProfile | null {
  const storage = safeLocalStorage()
  if (storage === null) {
    return null
  }
  try {
    return parseGuestProfile(storage.getItem(GUEST_PROFILE_STORAGE_KEY))
  } catch {
    return null
  }
}

export function useCommentGuest() {
  const store = useMemo(() => new GuestProfileStore(safeLocalStorage()), [])
  const profile = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot)

  return {
    profile,
    saveProfile: store.save,
    clearProfile: store.clear,
  }
}
