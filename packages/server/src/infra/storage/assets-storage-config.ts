import {
  assetsStorageSchema,
  type AssetsStorageKey,
  type AssetsStorageSettings,
} from '@kobato/api/floor/settings/sections/assets'

export const ASSETS_STORAGE_KEYS: readonly AssetsStorageKey[] = assetsStorageSchema.keyof().options

export type ResolvedAssetsStorageSettings = {
  [Key in AssetsStorageKey]-?: Exclude<AssetsStorageSettings[Key], undefined>
}

export const EMPTY_ASSETS_STORAGE: Readonly<ResolvedAssetsStorageSettings> = {
  enabled: false,
  endpoint: '',
  region: '',
  bucket: '',
  accessKeyId: '',
  secretAccessKey: '',
  forcePathStyle: false,
  urlTemplate: '',
}

export const ASSETS_STORAGE_STRUCTURAL_KEYS: readonly AssetsStorageKey[] = [
  'enabled',
  'endpoint',
  'region',
  'bucket',
  'forcePathStyle',
]

export const ASSETS_STORAGE_TARGET_KEYS: readonly AssetsStorageKey[] = [
  'endpoint',
  'region',
  'bucket',
  'accessKeyId',
  'forcePathStyle',
]

type BooleanAssetsStorageKey = {
  [Key in AssetsStorageKey]: AssetsStorageSettings[Key] extends boolean ? Key : never
}[AssetsStorageKey]

type StringAssetsStorageKey = {
  [Key in AssetsStorageKey]: ResolvedAssetsStorageSettings[Key] extends string ? Key : never
}[AssetsStorageKey]

type UnclassifiedAssetsStorageKey = Exclude<AssetsStorageKey, BooleanAssetsStorageKey | StringAssetsStorageKey>

export const NO_UNCLASSIFIED_ASSETS_STORAGE_KEYS: UnclassifiedAssetsStorageKey extends never ? true : never = true

function isBooleanAssetsStorageKey(key: AssetsStorageKey): key is BooleanAssetsStorageKey {
  return typeof EMPTY_ASSETS_STORAGE[key] === 'boolean'
}

function isStringAssetsStorageKey(key: AssetsStorageKey): key is StringAssetsStorageKey {
  return typeof EMPTY_ASSETS_STORAGE[key] === 'string'
}

function setResolvedAssetsStorageValue<Key extends AssetsStorageKey>(
  target: ResolvedAssetsStorageSettings,
  key: Key,
  value: ResolvedAssetsStorageSettings[Key] | undefined,
): void {
  if (value === undefined) {
    return
  }
  target[key] = value
}

export function mergeAssetsStoragePatch(
  current: AssetsStorageSettings | null | undefined,
  patch: Record<string, unknown>,
): ResolvedAssetsStorageSettings {
  const merged: ResolvedAssetsStorageSettings = { ...EMPTY_ASSETS_STORAGE }
  for (const key of ASSETS_STORAGE_KEYS) {
    const patchValue: unknown = patch[key]
    if (isBooleanAssetsStorageKey(key)) {
      setResolvedAssetsStorageValue(merged, key, typeof patchValue === 'boolean' ? patchValue : current?.[key])
      continue
    }
    if (isStringAssetsStorageKey(key)) {
      setResolvedAssetsStorageValue(merged, key, typeof patchValue === 'string' ? patchValue : current?.[key])
    }
  }
  return merged
}

export function isStructuralAssetsStorageChange(
  merged: AssetsStorageSettings,
  current: AssetsStorageSettings,
): boolean {
  return ASSETS_STORAGE_STRUCTURAL_KEYS.some((key) => merged[key] !== current[key])
}

export function isSameAssetsStorageTarget(a: AssetsStorageSettings, b: AssetsStorageSettings): boolean {
  return ASSETS_STORAGE_TARGET_KEYS.every((key) => a[key] === b[key])
}
