import type { BrandingSlot } from '@kobato/api/floor/settings/sections/assets'

import { fromKeyValues, typedEntries } from '@kobato/api/floor/utils/type-guards'
import { createHash } from 'node:crypto'

export const SVG_SLOTS = [
  'faviconSvg',
  'logoSvg',
  'logoDarkSvg',
  'logoLargeSvg',
  'logoLargeDarkSvg',
] as const satisfies readonly BrandingSlot[]
export type SvgSlot = (typeof SVG_SLOTS)[number]
const SVG_SLOT_SET = new Set<string>(SVG_SLOTS)

export const BINARY_SLOTS = [
  'faviconIco',
  'appleTouchIcon',
  'icon192',
  'icon512',
  'openGraph',
  'blogPoster',
  'blogPosterDark',
  'defaultAvatar',
  'defaultMusicCover',
] as const satisfies readonly BrandingSlot[]
export type BinarySlot = (typeof BINARY_SLOTS)[number]
const BINARY_SLOT_SET = new Set<string>(BINARY_SLOTS)

const svgModules: Record<string, string> = import.meta.glob('./defaults/**/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const binaryModules: Record<string, string> = import.meta.glob(['./defaults/**/*.png', './defaults/**/*.ico'], {
  query: '?inline',
  import: 'default',
  eager: true,
})

function keyForFile(path: string): string {
  const filename = path.slice(path.lastIndexOf('/') + 1)
  const match = /^(.+?)\.(svg|ico|png)$/.exec(filename)
  if (!match) {
    throw new Error(`Unexpected default asset filename: ${filename}`)
  }
  const [, base, ext] = match
  const stem = base.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase())
  return ext === 'png' ? stem : `${stem}${ext === 'svg' ? 'Svg' : 'Ico'}`
}

function isExpectedSlot<S extends string>(expected: Set<string>, slot: string): slot is S {
  return expected.has(slot)
}

function indexBySlot<T, U, S extends string>(
  modules: Record<string, T>,
  expected: Set<string>,
  kind: 'svg' | 'binary',
  transform: (value: T) => U,
): Record<S, U> {
  const byKey = new Map<S, U>()
  for (const [path, value] of Object.entries(modules)) {
    const slot = keyForFile(path)
    if (!isExpectedSlot<S>(expected, slot)) {
      throw new Error(`Default ${kind} asset ${path} maps to unknown slot "${slot}"`)
    }
    byKey.set(slot, transform(value))
  }
  const entries: Array<[S, U]> = []
  for (const slot of expected) {
    const narrowed = isExpectedSlot<S>(expected, slot) ? slot : undefined
    const value = byKey.get(narrowed!)
    if (narrowed === undefined || value === undefined) {
      throw new Error(`Missing default ${kind} asset for slot "${slot}"`)
    }
    entries.push([narrowed, value])
  }
  return fromKeyValues(entries)
}

export const DEFAULT_SVG: Readonly<Record<SvgSlot, string>> = indexBySlot(svgModules, SVG_SLOT_SET, 'svg', (raw) => raw)

function dataUriToBuffer(uri: string): Buffer {
  const match = /^data:[^;]+;base64,(.+)$/.exec(uri)
  if (!match) {
    throw new Error(`Expected base64 data URI, got: ${uri.slice(0, 80)}`)
  }
  return Buffer.from(match[1], 'base64')
}

export const DEFAULT_BINARY: Readonly<Record<BinarySlot, Buffer>> = indexBySlot(
  binaryModules,
  BINARY_SLOT_SET,
  'binary',
  dataUriToBuffer,
)

function hashRecord<K extends string>(record: Record<K, Buffer | string>): Record<K, string> {
  return fromKeyValues(typedEntries(record).map(([k, v]) => [k, createHash('sha256').update(v).digest('hex')] as const))
}

export const DEFAULT_SVG_ETAG: Readonly<Record<SvgSlot, string>> = hashRecord(DEFAULT_SVG)
export const DEFAULT_BINARY_ETAG: Readonly<Record<BinarySlot, string>> = hashRecord(DEFAULT_BINARY)
