import z from 'zod'

export const jsonArraySchema = z.array(z.json())
export const jsonValueSchema = z.json()

interface ReadableStorage {
  getItem: (key: string) => string | null
}

interface WritableStorage {
  setItem: (key: string, value: string) => void
}

export function parseStorageJson<S extends z.ZodType>(raw: string | null, schema: S): z.output<S> | null {
  if (raw === null) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    const result = schema.safeParse(parsed)
    return result.success ? result.data : null
  } catch {
    return null
  }
}

export function readStorageJson<S extends z.ZodType>(
  storage: ReadableStorage | null,
  key: string,
  schema: S,
): z.output<S> | null {
  if (storage === null) {
    return null
  }
  try {
    return parseStorageJson(storage.getItem(key), schema)
  } catch {
    return null
  }
}

export function writeStorageJson(storage: WritableStorage | null, key: string, value: unknown): void {
  if (storage === null) {
    return
  }
  try {
    storage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage disabled or quota exceeded: callers fall back to in-memory state.
  }
}
