import { COMMENT_NODE_TYPES, FULL_EDITOR_NODE_TYPES, nodeUnion } from '@kobato/api/floor/lexical/node-catalog'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const CATALOG = 'packages/api/src/floor/lexical/node-catalog.ts'
const WHITELIST = 'packages/api/src/floor/lexical/node-whitelist.ts'

function importsAsideLeaf(source: string): boolean {
  return source.includes('@kobato/document/nodes/base/nodes/aside/AsideNode')
}

describe('G3 lexical node model single source', () => {
  it('derives the wire type union and whitelist literals from the same node schema union', () => {
    const schemaTypes = nodeUnion.options.map((s) => s.shape.type.value)
    expect([...FULL_EDITOR_NODE_TYPES]).toEqual(schemaTypes)
    expect(COMMENT_NODE_TYPES.length).toBeGreaterThan(0)
    for (const type of COMMENT_NODE_TYPES) {
      expect(FULL_EDITOR_NODE_TYPES).toContain(type)
    }
  })

  it('keeps the schema catalog free of hand-maintained type alias unions and literal list mirrors', () => {
    const catalogSource = readFileSync(join(REPO_ROOT, CATALOG), 'utf8')
    expect(catalogSource).toMatch(/export type LexicalNodeJson = (?!\s*\{)/)
    expect(catalogSource).not.toMatch(/export type LexicalNodeJson =\s*\{/)
    const whitelistSource = readFileSync(join(REPO_ROOT, WHITELIST), 'utf8')
    expect(whitelistSource).not.toContain('paragraph')
    expect(whitelistSource).not.toContain('FULL_EDITOR_NODE_TYPES')
    expect(whitelistSource).not.toContain('COMMENT_NODE_TYPES')
  })

  it('keeps a single AsideNode module and a single AsideNode test suite', () => {
    expect(existsSync(join(REPO_ROOT, 'packages/document/src/nodes/base/nodes/aside/AsideNode.ts'))).toBe(false)
    expect(existsSync(join(REPO_ROOT, 'packages/document/src/nodes/base/nodes/aside/AsideParser.ts'))).toBe(false)
    expect(existsSync(join(REPO_ROOT, 'packages/inkling/tests/unit/nodes/base/nodes/aside.test.ts'))).toBe(false)

    const offenders: string[] = []
    for (const rel of [
      'packages/document/src/nodes/base-nodes.ts',
      'packages/document/src/nodes/base/default-base-nodes.ts',
      'packages/document/src/html/renderer/transformers/element/simple-transformers.ts',
      'packages/inkling/src/plugins/behaviour/format-toolbar.ts',
      'packages/inkling/src/plugins/behaviour/keyboard-navigation/shortcuts.ts',
    ]) {
      if (importsAsideLeaf(readFileSync(join(REPO_ROOT, rel), 'utf8'))) {
        offenders.push(rel)
      }
    }
    expect(offenders).toEqual([])
    expect(importsAsideLeaf("import { AsideNode } from '@kobato/document/nodes/base/nodes/aside/AsideNode'")).toBe(true)
    expect(importsAsideLeaf("import { AsideNode } from '@kobato/document/nodes/AsideNode'")).toBe(false)
  })

  it('composes comment and article node sets directly instead of filtering a larger list down', () => {
    for (const rel of [
      'packages/document/src/markdown/comment-nodes.ts',
      'apps/kobato/src/ui/editor/page-editor-nodes.ts',
    ]) {
      expect(readFileSync(join(REPO_ROOT, rel), 'utf8')).not.toContain('excludeBaseNodes(')
    }
  })
})
