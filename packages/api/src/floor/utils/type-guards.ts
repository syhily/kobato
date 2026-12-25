export function typedDefault<T>(value: T): T {
  return value
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isMemberOf<const T extends readonly unknown[]>(list: T, value: unknown): value is T[number] {
  return list.some((item) => item === value)
}

export function isNonEmptyArray<T>(value: readonly T[]): value is [T, ...T[]] {
  return value.length > 0
}

function isKeyOf<T extends object>(object: T, key: PropertyKey): key is Extract<keyof T, PropertyKey> {
  return Object.prototype.propertyIsEnumerable.call(object, key)
}

export function typedKeys<T extends object>(object: T): Array<keyof T> {
  return Reflect.ownKeys(object).filter((key) => isKeyOf(object, key))
}

export function typedEntries<T extends object>(object: T): Array<[keyof T, T[keyof T]]> {
  const keys = typedKeys(object)
  const out: Array<[keyof T, T[keyof T]]> = []
  for (const key of keys) {
    out.push([key, object[key]])
  }
  return out
}

export type KeyValueMap<Entries extends readonly (readonly [string, unknown])[]> = {
  [Entry in Entries[number] as Entry[0]]: Entry[1]
}

export function fromKeyValues<K extends string, V>(entries: Iterable<readonly [K, V]>): Record<K, V>
export function fromKeyValues<const Entries extends readonly (readonly [string, unknown])[]>(
  entries: Entries,
): KeyValueMap<Entries>
export function fromKeyValues(entries: Iterable<readonly [string, unknown]>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of entries) {
    out[key] = value
  }
  return out
}

export function narrowWith<T>(
  value: unknown,
  check: (candidate: object) => boolean,
  ..._witness: readonly T[]
): value is T {
  return value !== null && (typeof value === 'object' || typeof value === 'function') && check(value)
}
