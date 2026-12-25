import { REPO_ROOT } from '@kobato/test/repo-root'
import { walkFiles } from '@tests/arch/repo-files'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SERVER_SRC = 'packages/server/src'
const EMAIL_TEMPLATES = `${SERVER_SRC}/infra/email/templates`

function requireSettingsSectionCallCount(source: string): number {
  return source.split('requireSettingsSection(').length - 1
}

function importsSettingsHolder(source: string): boolean {
  return source.includes('@kobato/server/infra/settings-holder')
}

describe('G2 settings injection and email environment boundaries', () => {
  it('has no implicit global requireSettingsSection fallback in server source', () => {
    const holder = readFileSync(join(REPO_ROOT, `${SERVER_SRC}/infra/settings-holder.ts`), 'utf8')
    expect(holder).not.toContain('export function requireSettingsSection(')
    const offenders = walkFiles(SERVER_SRC).filter(
      (file) => requireSettingsSectionCallCount(readFileSync(join(REPO_ROOT, file), 'utf8')) > 0,
    )
    expect(offenders).toEqual([])
    expect(requireSettingsSectionCallCount("requireSettingsSection('mail')")).toBe(1)
    expect(requireSettingsSectionCallCount("requireBlogSettingsSection('mail', settings)")).toBe(0)
  })

  it('keeps every email template free of global settings and translator reads (site prop is required)', () => {
    const files = walkFiles(EMAIL_TEMPLATES, { extensions: ['.ts', '.tsx'] })
    expect(files.length).toBeGreaterThan(5)
    const offenders: string[] = []
    for (const file of files) {
      const source = readFileSync(join(REPO_ROOT, file), 'utf8')
      if (importsSettingsHolder(source) || source.includes('settings/getters') || source.includes('emailTranslator(')) {
        offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
  })

  it('keeps global settings-holder imports out of http controllers, pipelines, and domain business logic', () => {
    const scoped = [...walkFiles(`${SERVER_SRC}/http/controllers`), ...walkFiles(`${SERVER_SRC}/http/pipelines`)]
    const offenders = scoped.filter((file) => importsSettingsHolder(readFileSync(join(REPO_ROOT, file), 'utf8')))
    expect(offenders).toEqual([])
  })

  it('deleted the global-reading email translator shim', () => {
    expect(existsSync(join(REPO_ROOT, `${SERVER_SRC}/infra/email/translator.ts`))).toBe(false)
  })

  it('keeps infra storage public-url free of global settings snapshot reads', () => {
    const source = readFileSync(join(REPO_ROOT, `${SERVER_SRC}/infra/storage/public-url.ts`), 'utf8')
    expect(source).not.toContain('settings-holder')
    expect(source).not.toContain('BLOG_SETTINGS_SNAPSHOT_SLOT')
  })
})
