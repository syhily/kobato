import type z from 'zod'

export interface Inflight {
  run<T>(key: string, run: () => Promise<T>, schema: z.ZodType<T>): Promise<T>
  size(): number
  has(key: string): boolean
}

export function createInflight(): Inflight {
  const requests = new Map<string, Promise<unknown>>()
  return {
    run<T>(key: string, run: () => Promise<T>, schema: z.ZodType<T>): Promise<T> {
      const pending = requests.get(key)
      if (pending !== undefined) {
        return pending.then((value: unknown) => schema.parse(value))
      }
      const started: Promise<T> = run().finally(() => {
        requests.delete(key)
      })
      requests.set(key, started)
      return started
    },
    size: () => requests.size,
    has: (key: string) => requests.has(key),
  }
}
