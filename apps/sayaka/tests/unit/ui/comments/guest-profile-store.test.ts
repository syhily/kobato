import { describe, expect, it, vi } from 'vitest'

import { GUEST_PROFILE_STORAGE_KEY, GuestProfileStore } from '@/ui/comments/use-comment-guest'

function makeStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map<string, string>(Object.entries(initial))
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => {
      data.delete(key)
    },
    setItem: (key, value) => {
      data.set(key, value)
    },
  }
}

describe('GuestProfileStore', () => {
  it('keeps its cached profile referentially stable while the underlying string is unchanged', () => {
    const storage = makeStorage({
      [GUEST_PROFILE_STORAGE_KEY]: JSON.stringify({ name: 'Ada', email: 'ada@example.com' }),
    })
    const store = new GuestProfileStore(storage)
    const first = store.getSnapshot()
    expect(first).not.toBeNull()
    expect(store.getSnapshot()).toBe(first)
    store.save({ name: 'Ada Lovelace', email: 'ada@example.com' })
    expect(store.getSnapshot()).not.toBe(first)
  })

  it('isolates separate store instances so one instance write never leaks into another', () => {
    const storageA = makeStorage()
    const storageB = makeStorage()
    const a = new GuestProfileStore(storageA)
    const b = new GuestProfileStore(storageB)
    a.save({ name: 'Grace', email: 'g@example.com' })
    expect(a.getSnapshot()?.name).toBe('Grace')
    expect(b.getSnapshot()).toBeNull()
  })

  it('notifies a subscriber when a storage event arrives for the profile key', () => {
    const storage = makeStorage()
    const store = new GuestProfileStore(storage)
    const listener = vi.fn()
    const target = new EventTarget()
    const originalWindow = globalThis.window
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        addEventListener: target.addEventListener.bind(target),
        removeEventListener: target.removeEventListener.bind(target),
        localStorage: storage,
      },
    })
    try {
      const unsubscribe = store.subscribe(listener)
      target.dispatchEvent(new StorageEvent('storage', { key: GUEST_PROFILE_STORAGE_KEY }))
      expect(listener).toHaveBeenCalledTimes(1)
      target.dispatchEvent(new StorageEvent('storage', { key: 'unrelated-key' }))
      expect(listener).toHaveBeenCalledTimes(1)
      unsubscribe()
      target.dispatchEvent(new StorageEvent('storage', { key: GUEST_PROFILE_STORAGE_KEY }))
      expect(listener).toHaveBeenCalledTimes(1)
    } finally {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: originalWindow })
    }
  })
})
