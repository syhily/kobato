import type { ReleaseApp } from '@kobato/pack/dist/paths'
import type { ReleaseSource } from '@kobato/pack/instance/release-instance'

import { fail } from '@kobato/pack/instance/process'
import { releaseArchiveName } from '@kobato/pack/instance/release-instance'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { isAbsolute, join, resolve as resolvePath } from 'node:path'

export interface ReleaseSources {
  kobato: ReleaseSource
  sayaka: ReleaseSource
}

function toSource(arg: string | undefined, app: ReleaseApp): ReleaseSource {
  if (arg === undefined) {
    return { tarball: join(REPO_ROOT, 'dist', releaseArchiveName(app)) }
  }
  const path = isAbsolute(arg) ? arg : resolvePath(REPO_ROOT, arg)
  return arg.endsWith('.tar.gz') ? { tarball: path } : { dir: path }
}

const VALUE_FLAGS = new Set(['--external'])

export function parseReleaseSources(argv: readonly string[]): { sources: ReleaseSources; rest: string[] } {
  const positional: string[] = []
  const rest: string[] = []
  const args = [...argv]
  while (args.length > 0) {
    const arg = args.shift()
    if (arg === undefined) {
      break
    }
    if (!arg.startsWith('--')) {
      positional.push(arg)
      continue
    }
    rest.push(arg)
    if (!VALUE_FLAGS.has(arg)) {
      continue
    }
    const value = args.shift()
    if (value === undefined || value.startsWith('--')) {
      fail(`${arg} needs a value`)
    }
    rest.push(value)
  }
  if (positional.length === 1 || positional.length > 2) {
    fail('Usage: [options] [kobato release dir | tarball] [sayaka release dir | tarball] — pass both or neither')
  }
  const [kobatoArg, sayakaArg] = positional
  return { sources: { kobato: toSource(kobatoArg, 'kobato'), sayaka: toSource(sayakaArg, 'sayaka') }, rest }
}

export function describeSource(source: ReleaseSource): string {
  return 'tarball' in source ? source.tarball : source.dir
}
