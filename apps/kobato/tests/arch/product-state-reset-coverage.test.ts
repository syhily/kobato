import { readSource, walkFiles } from '@tests/arch/repo-files'
import { describe, expect, it } from 'vitest'

const SERVER_DIR = 'packages/server/src'

const RESET_HOOK = /export (?:async )?(?:function|const) (__(?:reset|clear)[A-Za-z0-9]+ForTests)\b/g
const REGISTERED_HOOK = /^registerProductStateReset\((__[A-Za-z0-9]+ForTests)\)/gm

interface ExcludedHook {
  readonly file: string
  readonly hook: string
  readonly reason: string
}

const EXCLUDED: readonly ExcludedHook[] = [
  {
    file: 'packages/server/src/domains/settings/services/section-changes.ts',
    hook: '__clearSectionChangeHandlersForTests',
    reason: 'handlers are installed once per worker by the memoized boot and never rebuilt',
  },
  {
    file: 'packages/server/src/domains/storage/s3-migration.ts',
    hook: '__resetS3MigrationForTests',
    reason: 'wired hooks are installed by the memoized boot and never rebuilt',
  },
  {
    file: 'packages/server/src/infra/dev-host-state.ts',
    hook: '__resetDevHostStateForTests',
    reason:
      'wipes the global dev-host slot: the disposers registered at module evaluation and the engine handle caches and migrations-ran flag the boot writes',
  },
  {
    file: 'packages/server/src/infra/job-registry.ts',
    hook: '__resetJobRegistrationsForTests',
    reason:
      'entries are filled by top-level registerJob calls in nine modules and are never re-created in a reused worker',
  },
  {
    file: 'packages/server/src/infra/job-registry.ts',
    hook: '__resetJobHandleForTests',
    reason:
      'bootDatabase memoizes its bootPromise at module scope, so a cleared handle getter is not re-wired in a reused worker',
  },
]

function exportedResetHooks(source: string): Set<string> {
  return new Set([...source.matchAll(RESET_HOOK)].map((match) => match[1]))
}

function registeredResetHooks(source: string): Set<string> {
  return new Set([...source.matchAll(REGISTERED_HOOK)].map((match) => match[1]))
}

function unaccountedHooks(source: string, excludedHooks: ReadonlySet<string>): string[] {
  const registered = registeredResetHooks(source)
  return [...exportedResetHooks(source)].filter((hook) => !registered.has(hook) && !excludedHooks.has(hook))
}

const hooks = walkFiles(SERVER_DIR).flatMap((file) =>
  [...readSource(file).matchAll(RESET_HOOK)].map((match) => ({ file, hook: match[1] })),
)

describe('product state reset coverage', () => {
  it('every reset hook either registers with the per-file door or carries an audited exclusion row', () => {
    const excludedHooksByFile = new Map<string, Set<string>>()
    const reasonLinesByFile = new Map<string, string[]>()
    for (const { file, hook, reason } of EXCLUDED) {
      const names = excludedHooksByFile.get(file) ?? new Set<string>()
      names.add(hook)
      excludedHooksByFile.set(file, names)
      const lines = reasonLinesByFile.get(file) ?? []
      lines.push(`${hook}: ${reason}`)
      reasonLinesByFile.set(file, lines)
    }
    const files = new Set<string>([...hooks.map(({ file }) => file), ...excludedHooksByFile.keys()])
    const unaccounted = [...files].flatMap((file) =>
      unaccountedHooks(readSource(file), excludedHooksByFile.get(file) ?? new Set<string>()).map((missed) => {
        const recorded = reasonLinesByFile.get(file) ?? []
        const context = recorded.length === 0 ? 'no exclusion rows recorded for this file' : recorded.join('; ')
        return `${file}: ${missed} — recorded exclusions: ${context}`
      }),
    )
    expect(
      unaccounted.sort(),
      'a reset hook leaves module-scoped state behind across reused workers: register it beside its definition with registerProductStateReset(...) or record why the per-file door must skip it in EXCLUDED',
    ).toEqual([])
  })

  it('registerProductStateReset accepts only reset hooks exported by the same file and only at column 0', () => {
    const offenders: string[] = []
    for (const file of walkFiles(SERVER_DIR)) {
      const source = readSource(file)
      const exported = exportedResetHooks(source)
      for (const registered of registeredResetHooks(source)) {
        if (!exported.has(registered)) {
          offenders.push(`${file}: ${registered}`)
        }
      }
    }
    expect(
      offenders,
      'the door only runs exported __reset/__clear ForTests hooks registered at their definition',
    ).toEqual([])
  })

  it('exclusion rows stay live and every row records its reason', () => {
    const detected = new Map<string, Set<string>>()
    for (const { file, hook } of hooks) {
      const names = detected.get(file) ?? new Set<string>()
      names.add(hook)
      detected.set(file, names)
    }
    const stale: string[] = []
    const reasonless: string[] = []
    for (const { file, hook, reason } of EXCLUDED) {
      if (!detected.get(file)?.has(hook)) {
        stale.push(`${file}: ${hook}`)
      }
      if (reason.trim() === '') {
        reasonless.push(`${file}: ${hook}`)
      }
    }
    expect(stale, 'drop the stale exclusion row — the file no longer exports that reset hook').toEqual([])
    expect(reasonless, 'every exclusion row must carry its reason in the table').toEqual([])
  })

  it('detector self-test: resets and clears count at their export sites, installs and sets and getters never', () => {
    const hookCases: Array<[string, string, string | null]> = [
      ['reset function', 'export function __resetThingForTests(): void {}', '__resetThingForTests'],
      [
        'clear async function',
        'export async function __clearThingForTests(): Promise<void> {}',
        '__clearThingForTests',
      ],
      ['reset const arrow', 'export const __resetThingForTests = (): void => {}', '__resetThingForTests'],
      [
        'clear multiline signature',
        'export function __clearThingForTests(\n  first: string,\n): void {}',
        '__clearThingForTests',
      ],
      [
        'reset function with digits counts',
        'export function __resetS3MigrationForTests(): void {}',
        '__resetS3MigrationForTests',
      ],
      ['install function is ignored', 'export function __installThingForTests(): void {}', null],
      ['set function is ignored', 'export function __setThingForTests(value: number): void {}', null],
      [
        'digit-named set function is ignored',
        'export function __setS3MigrationTargetFactoryForTests(value: number): void {}',
        null,
      ],
      ['getter is ignored', 'export function __rateLimitKeysForTests(): string[] {\n  return []\n}', null],
      ['non-exported reset is ignored', 'function __resetThingForTests(): void {}', null],
    ]
    const mismatches = hookCases
      .filter(([, source, expected]) => ([...exportedResetHooks(source)][0] ?? null) !== expected)
      .map(([name]) => name)
    expect(mismatches).toEqual([])
  })

  it('detector self-test: registrations satisfy the door only at column 0 beside their definition', () => {
    const registrationCases: Array<[string, string, string | null]> = [
      ['registration at column 0 counts', 'registerProductStateReset(__resetThingForTests)', '__resetThingForTests'],
      [
        'digit-named registration counts',
        'registerProductStateReset(__resetS3MigrationForTests)',
        '__resetS3MigrationForTests',
      ],
      [
        'registration above the definition counts',
        'registerProductStateReset(__resetThingForTests)\nexport function __resetThingForTests(): void {}',
        '__resetThingForTests',
      ],
      [
        'nested registration never counts',
        'export function __resetThingForTests(): void {}\nfunction wrapped(): void {\n  registerProductStateReset(__resetThingForTests)\n}',
        null,
      ],
      ['other registration target never counts', 'registerProductStateReset(someOtherReset)', null],
    ]
    const mismatches = registrationCases
      .filter(([, source, expected]) => ([...registeredResetHooks(source)][0] ?? null) !== expected)
      .map(([name]) => name)
    expect(mismatches).toEqual([])
  })

  it('a two-hook module is accounted per hook: the door covers one, the exclusion table covers the other', () => {
    const source = [
      'export function __resetThingForTests(): void {}',
      'registerProductStateReset(__resetThingForTests)',
      'export function __clearOtherForTests(): void {}',
    ].join('\n')
    expect(unaccountedHooks(source, new Set(['__clearOtherForTests']))).toEqual([])
    expect(unaccountedHooks(source, new Set<string>())).toEqual(['__clearOtherForTests'])
  })
})
