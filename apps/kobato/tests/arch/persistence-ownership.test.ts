import { REPO_ROOT } from '@kobato/test/repo-root'
import { PRODUCTION_WALK_IGNORE_DIRS, expectLivePaths, readSource, walkFiles } from '@tests/arch/repo-files'
import { createWorkspaceModel } from '@tests/arch/repo-graph'
import { importSpecifiers } from '@tests/arch/repo-imports'
import { describe, expect, it } from 'vitest'

const model = createWorkspaceModel(REPO_ROOT)

const DB_SRC = 'packages/db/src'
const BANNED_IMPORTS = ['node:sqlite', 'drizzle-orm', '@duckdb/node-api', '@duckdbfan/drizzle-duckdb'] as const
const BANNED_UNWRAP_NAMES = /\b(?:sqliteOf|sqliteEngineOf|engineOf|DuckDbEngine)\b/
const BANNED_QUERY_CALL =
  /\b(?:db|tx|client|handle)\.(?:select|insert|update|delete|transaction|prepare|exec|run|runAndReadAll)\s*\(/
const INDEXEDDB_OWNERS = new Set(['apps/kobato/src/ui/editor-shell/drafts/draft-store.ts'])
const BANNED_NATIVE_ACCESS = /\.(?:writer|reader)\.(?:run|runAndReadAll)\s*\(|\.client\.(?:prepare|exec)\s*\(/

function sourceOffenders(file: string, source: string): string[] {
  const offenders: string[] = []
  for (const specifier of importSpecifiers(source)) {
    if (BANNED_IMPORTS.some((banned) => specifier === banned || specifier.startsWith(`${banned}/`))) {
      offenders.push(`${file}: persistence driver import ${specifier}`)
    }
  }
  if (BANNED_UNWRAP_NAMES.test(source)) {
    offenders.push(`${file}: native unwrap seam escaped @kobato/db`)
  }
  if (
    file.startsWith('packages/server/src/') ||
    file.startsWith('apps/kobato/src/') ||
    file.startsWith('apps/sayaka/src/')
  ) {
    if (BANNED_QUERY_CALL.test(source) && !INDEXEDDB_OWNERS.has(file)) {
      offenders.push(`${file}: query builder or native statement call`)
    }
    if (BANNED_NATIVE_ACCESS.test(source)) {
      offenders.push(`${file}: native connection access`)
    }
    if (/\bCHECKPOINT\b/.test(source)) {
      offenders.push(`${file}: raw DuckDB CHECKPOINT`)
    }
  }
  return offenders
}

function productionOffenders(): string[] {
  const files: string[] = []
  for (const pkg of model.packages) {
    if (!pkg.dir.startsWith('apps/') && !pkg.dir.startsWith('packages/')) {
      continue
    }
    if (`${pkg.dir}/src` === DB_SRC) {
      continue
    }
    files.push(...walkFiles(`${pkg.dir}/src`, { ignore: PRODUCTION_WALK_IGNORE_DIRS, missing: 'skip' }))
  }
  return files.flatMap((file) => sourceOffenders(file, readSource(file)))
}

describe('persistence ownership', () => {
  it('keeps every SQLite/DuckDB driver, unwrap seam, and statement inside @kobato/db', () => {
    expectLivePaths([...INDEXEDDB_OWNERS], 'INDEXEDDB_OWNERS')
    expect(productionOffenders()).toEqual([])
  })

  it('detects driver imports, unwrap seams, query calls, and native statements', () => {
    const offenders = sourceOffenders(
      'packages/server/src/example.ts',
      [
        "import { DatabaseSync } from 'node:sqlite'",
        "import { sqliteOf } from '@kobato/db/sqlite/database'",
        'db.select()',
        "handle.writer.run('CHECKPOINT')",
      ].join('\n'),
    )
    expect(offenders).toHaveLength(5)
  })
})
