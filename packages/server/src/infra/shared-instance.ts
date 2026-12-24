import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'

const SHARED_INSTANCES_SLOT = Symbol.for('kobato.server.shared-instances')

function sharedInstances(): Map<string, unknown> {
  const existing = unsafeCast<Map<string, unknown> | undefined>(Reflect.get(globalThis, SHARED_INSTANCES_SLOT))
  if (existing !== undefined) {
    return existing
  }
  const created = new Map<string, unknown>()
  Reflect.set(globalThis, SHARED_INSTANCES_SLOT, created)
  return created
}

export function sharedInstance<T>(key: string, create: () => T): T {
  const instances = sharedInstances()
  if (!instances.has(key)) {
    instances.set(key, create())
  }
  return unsafeCast<T>(instances.get(key))
}

export class CallbackSlot<T extends (...args: never[]) => unknown> {
  private current: T | null = null

  set(next: T): void {
    this.current = next
  }

  clear(): void {
    this.current = null
  }

  has(): boolean {
    return this.current !== null
  }

  require(message: string): T {
    if (this.current === null) {
      throw new Error(message)
    }
    return this.current
  }
}
