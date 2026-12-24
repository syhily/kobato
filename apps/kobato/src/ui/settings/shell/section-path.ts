import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { SectionAdminOutput, SettingsSectionPatch } from '@kobato/api/floor/settings/types'

import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'

type PathValue<T, P extends string> = P extends `${infer Head}.${infer Tail}`
  ? Head extends keyof T
    ? PathValue<NonNullable<T[Head]>, Tail>
    : never
  : P extends keyof T
    ? NonNullable<T[P]>
    : never

export function readSectionPath<Section extends SettingsSection, P extends string>(
  source: SectionAdminOutput<Section>,
  path: P,
): PathValue<SectionAdminOutput<Section>, P>
export function readSectionPath<Section extends SettingsSection>(
  source: SectionAdminOutput<Section>,
  path: undefined,
): SectionAdminOutput<Section>
export function readSectionPath(source: unknown, path: string): unknown
export function readSectionPath(source: unknown, path: string | undefined): unknown {
  if (path === undefined) {
    return source
  }
  let node: unknown = source
  for (const key of path.split('.')) {
    if (!isRecord(node)) {
      return node
    }
    node = Reflect.get(node, key)
  }
  return node
}

export function buildSectionPatch<Section extends SettingsSection, P extends string>(
  state: PathValue<SectionAdminOutput<Section>, P>,
  path: P,
): SettingsSectionPatch<Section>
export function buildSectionPatch<Section extends SettingsSection>(
  state: SectionAdminOutput<Section>,
  path: undefined,
): SettingsSectionPatch<Section>
export function buildSectionPatch(source: unknown, path: string): unknown
export function buildSectionPatch(state: unknown, path: string | undefined): unknown {
  if (path === undefined) {
    return state
  }
  const keys = path.split('.')
  let acc: unknown = state
  for (let i = keys.length - 1; i >= 0; i--) {
    const level: Record<string, unknown> = {}
    level[keys[i] ?? ''] = acc
    acc = level
  }
  return unsafeCast(acc)
}
