import { isRecord } from '@kobato/api/floor/utils/type-guards'

export function mergeSectionPatch<T extends object>(
  base: T,
  patch: Record<string, unknown>,
  seen: WeakSet<object> = new WeakSet(),
): T {
  return mergeRecord(base, patch, seen)
}

function mergeRecord<T extends object>(base: T, patch: Record<string, unknown>, seen: WeakSet<object>): T {
  const result = { ...base }
  for (const key of Object.keys(patch)) {
    const patchVal = patch[key]
    const baseVal = Reflect.get(result, key)
    if (isRecord(patchVal) && isRecord(baseVal)) {
      if (seen.has(patchVal)) {
        continue
      }
      seen.add(patchVal)
      Object.assign(result, { [key]: mergeRecord(baseVal, patchVal, seen) })
    } else {
      Object.assign(result, { [key]: patchVal })
    }
  }
  return result
}
