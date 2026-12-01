export function assertString(value: unknown): string {
  if (typeof value !== 'string') {
    throw new TypeError('expected a string')
  }
  return value
}

export function assertNumber(value: unknown): number {
  if (typeof value !== 'number') {
    throw new TypeError('expected a number')
  }
  return value
}

export function assertBoolean(value: unknown): boolean {
  if (typeof value !== 'boolean') {
    throw new TypeError('expected a boolean')
  }
  return value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function assertRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new TypeError('expected a record object')
  }
  return value
}

export function assertArray(value: unknown): unknown[] {
  if (!Array.isArray(value)) {
    throw new TypeError('expected an array')
  }
  return value
}

export function assertInstance<T>(value: unknown, ctor: abstract new (...args: never[]) => T): T {
  if (!(value instanceof ctor)) {
    throw new TypeError(`expected an instance of ${ctor.name}`)
  }
  return value
}

export function assertFormData(value: unknown): FormData {
  if (!(value instanceof FormData)) {
    throw new TypeError('expected FormData')
  }
  return value
}
