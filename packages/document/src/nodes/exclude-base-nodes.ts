import { isRecord } from '@kobato/api/floor/utils/type-guards'

function staticGetType(value: object): (() => unknown) | undefined {
  const candidate: unknown = Reflect.get(value, 'getType')
  if (typeof candidate !== 'function') {
    return undefined
  }
  return () => Reflect.apply(candidate, value, [])
}

function nodeTypeOf(entry: unknown): string | undefined {
  if (typeof entry !== 'function' && !isRecord(entry)) {
    return undefined
  }
  const direct = staticGetType(entry)
  if (direct !== undefined) {
    const type = direct()
    return typeof type === 'string' ? type : undefined
  }
  const replace: unknown = Reflect.get(entry, 'replace')
  if (typeof replace === 'function' || (typeof replace === 'object' && replace !== null)) {
    const replacedGetType = staticGetType(replace)
    if (replacedGetType !== undefined) {
      const type = replacedGetType()
      return typeof type === 'string' ? type : undefined
    }
  }
  return undefined
}

export function excludeBaseNodes<TEntry>(nodes: readonly TEntry[], excludedTypes: ReadonlySet<string>): TEntry[] {
  return nodes.filter((entry) => {
    const type = nodeTypeOf(entry)
    return type === undefined || !excludedTypes.has(type)
  })
}
