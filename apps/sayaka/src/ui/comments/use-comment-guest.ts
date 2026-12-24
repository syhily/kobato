import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { useMemo, useSyncExternalStore } from 'react'

export interface CommentGuestProfile {
  name: string
  email: string
  link?: string
  avatar?: string
}

export const GUEST_PROFILE_STORAGE_KEY = 'comment-guest-profile'

function isCommentGuestProfile(value: unknown): value is CommentGuestProfile {
  if (!isRecord(value)) {
    return false
  }
  if (typeof value.name !== 'string' || typeof value.email !== 'string') {
    return false
  }
  if (value.link !== undefined && typeof value.link !== 'string') {
    return false
  }
  if (value.avatar !== undefined && typeof value.avatar !== 'string') {
    return false
  }
  return true
}

export function parseGuestProfile(raw: string | null): CommentGuestProfile | null {
  if (!raw) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    return isCommentGuestProfile(parsed) ? parsed : null
  } catch {
    return null
  }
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
