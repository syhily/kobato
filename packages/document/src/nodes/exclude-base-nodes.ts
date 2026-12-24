function readProp(value: unknown, key: string): unknown {
  if ((typeof value !== 'object' || value === null) && typeof value !== 'function') {
    return undefined
  }
  const prop: unknown = Reflect.get(value, key)
  return prop
}

function staticGetType(value: unknown): (() => unknown) | undefined {
  const candidate = readProp(value, 'getType')
  if (typeof candidate !== 'function') {
    return undefined
  }
  return () => {
    const result: unknown = Reflect.apply(candidate, value, [])
    return result
  }
}

function nodeTypeOf(entry: unknown): string | undefined {
  const direct = staticGetType(entry)
  if (direct !== undefined) {
    const type = direct()
    return typeof type === 'string' ? type : undefined
  }
  const replaceGetType = staticGetType(readProp(entry, 'replace'))
  if (replaceGetType !== undefined) {
    const type = replaceGetType()
    return typeof type === 'string' ? type : undefined
  }
  return undefined
}

export function excludeBaseNodes<TEntry>(nodes: readonly TEntry[], excludedTypes: ReadonlySet<string>): TEntry[] {
  return nodes.filter((entry) => {
    const type = nodeTypeOf(entry)
    return type === undefined || !excludedTypes.has(type)
  })
}
