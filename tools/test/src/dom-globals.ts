import { installWebStreamGlobals } from '@kobato/test/web-streams'

class MockResizeObserver {
  observe(_target: Element, _options?: ResizeObserverOptions): void {
    return undefined
  }
  unobserve(_target: Element): void {
    return undefined
  }
  disconnect(): void {
    return undefined
  }
}

class MockIntersectionObserver {
  observe(_target: Element, _options?: IntersectionObserverInit): void {
    return undefined
  }
  unobserve(_target: Element): void {
    return undefined
  }
  disconnect(): void {
    return undefined
  }
  takeRecords(): IntersectionObserverEntry[] {
    return []
  }
}

export function installDomGlobals(): void {
  installWebStreamGlobals()

  const windowRef: typeof globalThis.window | undefined = globalThis.window
  if (typeof globalThis.DOMParser !== 'function' && windowRef?.DOMParser) {
    globalThis.DOMParser = windowRef.DOMParser
  }

  Object.defineProperty(globalThis, 'ResizeObserver', {
    value: MockResizeObserver,
    configurable: true,
    writable: true,
  })

  Object.defineProperty(globalThis, 'IntersectionObserver', {
    value: MockIntersectionObserver,
    configurable: true,
    writable: true,
  })

  class InMemoryStorage implements Storage {
    private readonly store = new Map<string, string>()
    get length() {
      return this.store.size
    }
    clear() {
      this.store.clear()
    }
    getItem(key: string) {
      return this.store.get(key) ?? null
    }
    key(index: number) {
      return [...this.store.keys()][index] ?? null
    }
    removeItem(key: string) {
      this.store.delete(key)
    }
    setItem(key: string, value: string) {
      this.store.set(key, value)
    }
  }

  if (typeof globalThis.localStorage?.setItem !== 'function') {
    Object.defineProperty(globalThis, 'localStorage', {
      value: new InMemoryStorage(),
      configurable: true,
      writable: true,
    })
  }
}
