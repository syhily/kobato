function narrowBox<T>(box: object, ..._witness: readonly T[]): box is { value: T } {
  return 'value' in box
}

export function testFixture<T>(value: unknown, ..._shape: readonly T[]): T {
  const box = { value }
  if (narrowBox<T>(box)) {
    return box.value
  }
  throw new TypeError('unreachable')
}
