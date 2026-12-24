import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'

export interface Inflight {
  <T>(key: string, run: () => Promise<T>): Promise<T>
  size(): number
  has(key: string): boolean
}

export function createInflight(): Inflight {
  const requests = new Map<string, Promise<unknown>>()
  const inflight = <T>(key: string, run: () => Promise<T>): Promise<T> => {
    const pending = requests.get(key)
    if (pending !== undefined) {
      return unsafeCast(pending)
    }
    const started = run().finally(() => {
      requests.delete(key)
    })
    requests.set(key, started)
    return started
  }
  inflight.size = () => requests.size
  inflight.has = (key: string) => requests.has(key)
  return inflight
}
