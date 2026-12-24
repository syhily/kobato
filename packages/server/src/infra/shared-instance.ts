import { globalSlot } from '@kobato/server/infra/global-slot'

const SHARED_INSTANCES_SLOT = Symbol.for('kobato.server.shared-instances')

function isUnknownMap(value: unknown): value is Map<string, unknown> {
  return value instanceof Map
}

function sharedInstances(): Map<string, unknown> {
  return globalSlot(SHARED_INSTANCES_SLOT, () => new Map<string, unknown>(), isUnknownMap)
}

export interface SharedInstanceKey<T> {
  readonly id: string
  readonly valueType?: T
}

export function defineSharedInstance<T>(id: string): SharedInstanceKey<T> {
  return { id }
}

export function sharedInstance<T>(token: SharedInstanceKey<T>, create: () => T): T
export function sharedInstance<T>(token: SharedInstanceKey<T>, create: () => T) {
  const instances = sharedInstances()
  if (!instances.has(token.id)) {
    instances.set(token.id, create())
  }
  return instances.get(token.id)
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
