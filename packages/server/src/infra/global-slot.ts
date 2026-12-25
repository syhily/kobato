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
