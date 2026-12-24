import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { globalSlot } from '@kobato/server/infra/global-slot'

const SHARED_INSTANCES_SLOT = Symbol.for('kobato.server.shared-instances')

function isUnknownMap(value: unknown): value is Map<string, unknown> {
  return value instanceof Map
}

function sharedInstances(): Map<string, unknown> {
  return globalSlot(SHARED_INSTANCES_SLOT, () => new Map<string, unknown>(), isUnknownMap)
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
