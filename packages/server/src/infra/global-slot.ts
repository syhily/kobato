export function getGlobalSlot(symbol: symbol): unknown {
  const value: unknown = Reflect.get(globalThis, symbol)
  return value
}

export function setGlobalSlot(symbol: symbol, value: unknown): void {
  Reflect.set(globalThis, symbol, value)
}

export function deleteGlobalSlot(symbol: symbol): void {
  Reflect.deleteProperty(globalThis, symbol)
}

export function globalSlot<T extends object>(
  symbol: symbol,
  create: () => T,
  guard: (value: unknown) => value is T,
): T {
  const existing = getGlobalSlot(symbol)
  if (guard(existing)) {
    return existing
  }
  const created = create()
  setGlobalSlot(symbol, created)
  return created
}
