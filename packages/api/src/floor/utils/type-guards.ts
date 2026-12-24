export function isDefined<T>(value: T | undefined): value is T {
  return value !== undefined
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isNonEmptyArray<T>(value: readonly T[]): value is [T, ...T[]] {
  return value.length > 0
}

export function typedKeys<T extends object>(object: T): Array<keyof T> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return Object.keys(object) as Array<keyof T>
}

export function typedEntries<T extends object>(object: T): Array<[keyof T, T[keyof T]]> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return Object.entries(object) as Array<[keyof T, T[keyof T]]>
}

export type KeyValueMap<E> = {
  [Item in E & readonly [PropertyKey, unknown] as Item[0]]: Item[1]
}

export function fromKeyValues<const E extends readonly (readonly [string, unknown])[]>(
  entries: E,
): KeyValueMap<E[number]> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of entries) {
    out[key] = value
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return out as KeyValueMap<E[number]>
}
