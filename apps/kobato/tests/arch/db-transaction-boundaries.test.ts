import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const DB_OPS_DIR = 'packages/db/src/sqlite/operations'
const DB_SCHEMA_DIR = 'packages/db/src/sqlite/schema'

const ASYNC_TX_CALLBACK = /\btransaction\s*\(\s*async\b/

function readTree(dir: string): { path: string; source: string }[] {
  const out: { path: string; source: string }[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = `${dir}/${entry.name}`
    if (entry.isDirectory()) {
      out.push(...readTree(full))
    } else if (entry.name.endsWith('.ts')) {
      out.push({ path: full, source: readFileSync(full, 'utf8') })
    }
  }
  return out
}

function jsonColumnsMissingType(source: string): string[] {
  const missing: string[] = []
  const lineRe = /(\w+):\s*text\('[^']+',\s*\{\s*mode:\s*'json'\s*\}\)([^\n,]*(?:\n\s+\.[^\n,]*)*)/g
  for (const match of source.matchAll(lineRe)) {
    const chain = match[2] ?? ''
    if (!chain.includes('$type<')) {
      missing.push(match[1] ?? '<unknown>')
    }
  }
  return missing
}

describe('M4 database and transaction boundaries', () => {
  it('detects async transaction callbacks with a positive probe', () => {
    expect(ASYNC_TX_CALLBACK.test('db.transaction(async (tx) => { await foo(tx) })')).toBe(true)
    expect(ASYNC_TX_CALLBACK.test('db.transaction((tx) => { foo(tx) })')).toBe(false)
  })

  it('forbids async transaction callbacks across server, db, and domain code', () => {
    const roots = ['packages/db/src', 'packages/server/src']
    const offenders: string[] = []
    for (const root of roots) {
      for (const file of readTree(root)) {
        if (ASYNC_TX_CALLBACK.test(file.source)) {
          offenders.push(file.path)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('deletes the cross-aggregate entity-lifecycle god module and its fake SqliteTx alias', () => {
    expect(existsSync('packages/db/src/sqlite/operations/content/entity-lifecycle.ts')).toBe(false)
    for (const file of readTree(DB_OPS_DIR)) {
      expect(file.source).not.toContain('NodeSQLiteDatabase')
    }
  })

  it('keeps entity-meta.ts free of tag table imports and writes', () => {
    const source = readFileSync(`${DB_OPS_DIR}/content/entity-meta.ts`, 'utf8')
    expect(source).not.toContain('schema/post-tag')
    expect(source).not.toContain('schema/taxonomy')
    expect(source).not.toContain('postTag')
    expect(source).not.toContain('slugRegistry')
  })

  it('keeps slug-registry.ts free of writes to tables outside slug_registry', () => {
    const source = readFileSync(`${DB_OPS_DIR}/content/slug-registry.ts`, 'utf8')
    const writeTargets = [...source.matchAll(/\.(?:insert|update|delete)\(\s*([A-Za-z_][A-Za-z0-9_]*)/g)].map(
      (m) => m[1],
    )
    expect(writeTargets.length).toBeGreaterThan(0)
    expect([...new Set(writeTargets)]).toEqual(['slugRegistry'])
  })

  it('keeps post-tag.ts free of writes to tables outside post_tag', () => {
    const source = readFileSync(`${DB_OPS_DIR}/content/post-tag.ts`, 'utf8')
    const writeTargets = [...source.matchAll(/\.(?:insert|update|delete)\(\s*([A-Za-z_][A-Za-z0-9_]*)/g)].map(
      (m) => m[1],
    )
    expect(writeTargets.length).toBeGreaterThan(0)
    expect([...new Set(writeTargets)]).toEqual(['postTag'])
  })

  it('detects an untyped json column with a positive probe', () => {
    const probe = "data: text('data', { mode: 'json' }).notNull(),"
    expect(jsonColumnsMissingType(probe)).toEqual(['data'])
  })

  it('declares $type on every mode: json column in the sqlite schema', () => {
    const missing: string[] = []
    for (const file of readTree(DB_SCHEMA_DIR)) {
      for (const col of jsonColumnsMissingType(file.source)) {
        missing.push(`${file.path}: ${col}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('orchestrates publishing multi-table writes inside synchronous transactions in publishing/entity-store.ts', () => {
    const store = readFileSync('packages/server/src/domains/publishing/entity-store.ts', 'utf8')
    expect(store).not.toContain('@kobato/db/sqlite/schema/')
    expect(store).toContain('ensureTagRows')
    expect(store).toContain('replacePostTagLinks')
    expect(store).toContain('removePostSearchIndex')
    expect(store).not.toMatch(/\bas\s+New(Post|Page)Meta/)
  })
})
