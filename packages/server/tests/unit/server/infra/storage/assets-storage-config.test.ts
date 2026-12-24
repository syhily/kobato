import {
  assetsStorageSchema,
  type AssetsStorageKey,
  type AssetsStorageSettings,
} from '@kobato/api/floor/settings/sections/assets'
import { describe, expect, it } from 'vitest'

import {
  ASSETS_STORAGE_KEYS,
  ASSETS_STORAGE_STRUCTURAL_KEYS,
  ASSETS_STORAGE_TARGET_KEYS,
  EMPTY_ASSETS_STORAGE,
  isSameAssetsStorageTarget,
  isStructuralAssetsStorageChange,
  mergeAssetsStoragePatch,
} from '../../../../../src/infra/storage/assets-storage-config'

const NON_STRUCTURAL_KEYS: readonly AssetsStorageKey[] = ['accessKeyId', 'secretAccessKey', 'urlTemplate']

const PATCH_VALUES: { [Key in AssetsStorageKey]: AssetsStorageSettings[Key] | undefined } = {
  enabled: false,
  endpoint: 'https://other.example.com',
  region: 'other-region',
  bucket: 'other-bucket',
  accessKeyId: 'other-access-key',
  secretAccessKey: 'other-secret',
  forcePathStyle: true,
  urlTemplate: '/img{src}',
}

const CURRENT: AssetsStorageSettings = {
  ...EMPTY_ASSETS_STORAGE,
  enabled: true,
  endpoint: 'https://s3.example.com',
  region: 'primary-region',
  bucket: 'primary-bucket',
  accessKeyId: 'primary-access-key',
  secretAccessKey: 'primary-secret',
  forcePathStyle: false,
  urlTemplate: '',
}

describe('storage/assets-storage-config — vocabulary', () => {
  it('derives the key list from the assets storage schema shape', () => {
    expect(ASSETS_STORAGE_KEYS).toEqual(Object.keys(assetsStorageSchema.shape))
  })

  it('classifies every schema key as structural or key-only', () => {
    expect([...ASSETS_STORAGE_STRUCTURAL_KEYS, ...NON_STRUCTURAL_KEYS].sort()).toEqual([...ASSETS_STORAGE_KEYS].sort())
    expect(ASSETS_STORAGE_STRUCTURAL_KEYS.filter((key) => NON_STRUCTURAL_KEYS.includes(key))).toEqual([])
  })
})

describe('storage/assets-storage-config — mergeAssetsStoragePatch', () => {
  it('falls back to the empty config when the patch and current are absent', () => {
    expect(mergeAssetsStoragePatch(null, {})).toEqual(EMPTY_ASSETS_STORAGE)
    expect(mergeAssetsStoragePatch(undefined, {})).toEqual(EMPTY_ASSETS_STORAGE)
  })

  it('lets a typed patch value win over current and default', () => {
    expect(mergeAssetsStoragePatch(CURRENT, { enabled: false }).enabled).toBe(false)
    expect(mergeAssetsStoragePatch(CURRENT, { endpoint: 'https://patch.example.com' }).endpoint).toBe(
      'https://patch.example.com',
    )
    expect(mergeAssetsStoragePatch(CURRENT, { secretAccessKey: 'patch-secret' }).secretAccessKey).toBe('patch-secret')
    expect(mergeAssetsStoragePatch(null, { forcePathStyle: true }).forcePathStyle).toBe(true)
  })

  it('ignores patch values of the wrong runtime type', () => {
    expect(mergeAssetsStoragePatch(CURRENT, { enabled: 'true' }).enabled).toBe(true)
    expect(mergeAssetsStoragePatch(CURRENT, { endpoint: 42 }).endpoint).toBe(CURRENT.endpoint)
    expect(mergeAssetsStoragePatch(CURRENT, { forcePathStyle: null }).forcePathStyle).toBe(false)
  })

  it('keeps the current value when the patch omits a key', () => {
    expect(mergeAssetsStoragePatch(CURRENT, {})).toEqual(CURRENT)
  })

  it('resolves an absent current value to the empty default', () => {
    const merged = mergeAssetsStoragePatch(null, { enabled: true })
    expect(merged.enabled).toBe(true)
    expect(merged.bucket).toBe('')
    expect(merged.secretAccessKey).toBe('')
  })

  it('resolves an undefined secretAccessKey on a present current to the empty default', () => {
    expect(mergeAssetsStoragePatch({ ...CURRENT, secretAccessKey: undefined }, {}).secretAccessKey).toBe('')
  })
})

describe('storage/assets-storage-config — isStructuralAssetsStorageChange', () => {
  it.each(ASSETS_STORAGE_STRUCTURAL_KEYS)('treats a %s change as structural while locked', (key) => {
    const changed = mergeAssetsStoragePatch(CURRENT, { [key]: PATCH_VALUES[key] })
    expect(isStructuralAssetsStorageChange(changed, CURRENT)).toBe(true)
  })

  it.each(NON_STRUCTURAL_KEYS)('treats a %s-only change as key-only while locked', (key) => {
    const changed = mergeAssetsStoragePatch(CURRENT, { [key]: PATCH_VALUES[key] })
    expect(isStructuralAssetsStorageChange(changed, CURRENT)).toBe(false)
  })
})

describe('storage/assets-storage-config — isSameAssetsStorageTarget', () => {
  it('matches identical configs', () => {
    expect(isSameAssetsStorageTarget(CURRENT, { ...CURRENT })).toBe(true)
  })

  it('ignores key-only fields when comparing migration targets', () => {
    const retargeted = mergeAssetsStoragePatch(CURRENT, { secretAccessKey: 'other-secret', urlTemplate: '/img{src}' })
    expect(isSameAssetsStorageTarget(CURRENT, retargeted)).toBe(true)
  })

  it.each(ASSETS_STORAGE_TARGET_KEYS)('treats a %s change as a new migration target', (key) => {
    const moved = mergeAssetsStoragePatch(CURRENT, { [key]: PATCH_VALUES[key] })
    expect(isSameAssetsStorageTarget(CURRENT, moved)).toBe(false)
  })
})
