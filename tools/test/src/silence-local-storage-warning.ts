export function silenceLocalStorageWarning(): void {
  if (Reflect.get(globalThis, '__localStorageWarningSilenced') === true) {
    return
  }
  Reflect.set(globalThis, '__localStorageWarningSilenced', true)
  const originalEmit: (...args: unknown[]) => unknown = process.emit.bind(process)
  const filteredEmit = function (this: NodeJS.Process, event: string | symbol, ...args: unknown[]): boolean {
    if (event === 'warning' && args[0] instanceof Error && args[0].message.includes('--localstorage-file')) {
      return false
    }
    const emitted: unknown = Reflect.apply(originalEmit, process, [event, ...args])
    return typeof emitted === 'boolean' && emitted
  }
  process.emit = filteredEmit
}
