if (typeof window !== 'undefined') {
  Object.defineProperty(globalThis, '__zod_globalConfig', {
    value: { jitless: true },
    writable: true,
    configurable: true,
    enumerable: true,
  })
}
