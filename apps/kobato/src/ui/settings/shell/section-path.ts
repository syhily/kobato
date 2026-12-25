import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { SectionAdminOutput, SettingsSectionPatch } from '@kobato/api/floor/settings/types'

import { isRecord, narrowWith } from '@kobato/api/floor/utils/type-guards'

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
export function readSectionPath(source: unknown, path: string | undefined): unknown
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
export function buildSectionPatch(state: unknown, path: string | undefined): SettingsSectionPatch<SettingsSection>
export function buildSectionPatch(state: unknown, path: string | undefined): SettingsSectionPatch<SettingsSection> {
  let acc: unknown = state
  if (path !== undefined) {
    const keys = path.split('.')
    for (let i = keys.length - 1; i >= 0; i--) {
      const level: Record<string, unknown> = {}
      level[keys[i] ?? ''] = acc
      acc = level
    }
  }
  if (!narrowWith<SettingsSectionPatch<SettingsSection>>(acc, isRecord)) {
    throw new TypeError('section patch must build a plain object')
  }
  return acc
}
