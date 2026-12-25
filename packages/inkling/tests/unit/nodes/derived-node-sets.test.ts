import type { Transformer } from '@lexical/markdown'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { DEFAULT_HTML_NODES } from '@kobato/document/html/default-html-nodes'
import { CARD_TRANSFORMERS, MARKDOWN_NODES } from '@kobato/document/markdown/round-trip'
import { DEFAULT_BASE_NODES } from '@kobato/document/nodes/base/default-base-nodes'
import { CARD_DECLARATIONS, type AnyCardDeclaration } from '@kobato/document/nodes/cards/index'
import DEFAULT_NODES from '@kobato/inkling/nodes/DefaultNodes'
import { describe, expect, it } from 'vitest'

function nodeSetSnapshot(nodes: readonly unknown[]): string[] {
  return nodes.map((entry) => {
    if (typeof entry === 'function' && 'getType' in entry && typeof entry.getType === 'function') {
      return testFixture<{ getType: () => string }>(entry).getType()
    }
    if (entry && typeof entry === 'object' && 'replace' in entry) {
      const { replace } = entry
      if (typeof replace === 'function' && 'getType' in replace && typeof replace.getType === 'function') {
        return `replace:${testFixture<{ getType: () => string }>(replace).getType()}`
      }
    }
    return 'undefined'
  })
}

function transformerSnapshot(transformers: readonly Transformer[]): string[] {
  return transformers.map((transformer) => {
    if (!('dependencies' in transformer) || !Array.isArray(transformer.dependencies)) {
      return ''
    }
    return transformer.dependencies
      .map((nodeClass) =>
        typeof nodeClass === 'function' && 'getType' in nodeClass && typeof nodeClass.getType === 'function'
          ? nodeClass.getType()
          : '',
      )
      .join(',')
  })
}

function declarationMarkdown(declaration: AnyCardDeclaration) {
  return 'markdown' in declaration ? declaration.markdown : undefined
}

const CARD_NODE_TYPES = CARD_DECLARATIONS.map((declaration) => declaration.nodeType)
const MARKDOWN_CARDS = CARD_DECLARATIONS.filter((declaration) => declarationMarkdown(declaration) !== undefined)
const TRANSFORMER_CARD_NODE_TYPES = CARD_DECLARATIONS.flatMap((declaration) => {
  const markdown = declarationMarkdown(declaration)
  return markdown?.kind === 'fence' || declaration.nodeType === 'image' ? [declaration.nodeType] : []
})
const CARD_TYPES = new Set<string>(CARD_NODE_TYPES)

function partitionCardTypes(types: readonly string[]): [string[], string[]] {
  return [types.filter((type) => CARD_TYPES.has(type)), types.filter((type) => !CARD_TYPES.has(type))]
}

const WEB_EDITOR_BASE_NODE_TYPES = [
  'extended-text',
  'replace:text',
  'heading',
  'extended-heading',
  'replace:heading',
  'quote',
  'extended-quote',
  'replace:quote',
  'list',
  'listitem',
  'aside',
  'link',
  'autolink',
  'table',
  'tablerow',
  'tablecell',
] as const

const WEB_EDITOR_TAIL_NODE_TYPES = ['tk', 'at-link', 'at-link-search', 'zwnj', 'math-inline', 'footnote-ref'] as const

describe('derived node sets match the declarations plus the hand-maintained remainder', () => {
  it('@kobato/inkling/nodes/DefaultNodes (web editor node set, exact registration order)', () => {
    expect(nodeSetSnapshot(DEFAULT_NODES)).toEqual([
      ...WEB_EDITOR_BASE_NODE_TYPES,
      ...CARD_NODE_TYPES,
      ...WEB_EDITOR_TAIL_NODE_TYPES,
    ])
  })

  it('@kobato/document/nodes/base/default-base-nodes DEFAULT_BASE_NODES (base node set)', () => {
    const [cards, rest] = partitionCardTypes(nodeSetSnapshot(DEFAULT_BASE_NODES))
    expect(rest).toEqual([
      'extended-text',
      'replace:text',
      'extended-heading',
      'replace:heading',
      'extended-quote',
      'replace:quote',
      'markdown',
      'aside',
      'tk',
      'at-link',
      'at-link-search',
      'zwnj',
      'math-inline',
      'footnote-ref',
    ])
    expect(cards).toEqual(CARD_NODE_TYPES)
  })

  it('@kobato/document/html/default-html-nodes DEFAULT_HTML_NODES', () => {
    const [cards, rest] = partitionCardTypes(nodeSetSnapshot(DEFAULT_HTML_NODES))
    expect(rest).toEqual([
      'heading',
      'link',
      'autolink',
      'listitem',
      'list',
      'quote',
      'extended-text',
      'replace:text',
      'extended-heading',
      'replace:heading',
      'extended-quote',
      'replace:quote',
      'markdown',
      'aside',
      'tk',
      'at-link',
      'at-link-search',
      'zwnj',
      'math-inline',
      'footnote-ref',
      'table',
      'tablerow',
      'tablecell',
    ])
    expect(cards).toEqual(CARD_NODE_TYPES)
  })

  it('@kobato/document/markdown/round-trip MARKDOWN_NODES mounts every card with a markdown spec', () => {
    const [cards, rest] = partitionCardTypes(nodeSetSnapshot(MARKDOWN_NODES))
    expect(rest).toEqual(['heading', 'quote', 'list', 'listitem', 'link', 'table', 'tablerow', 'tablecell', 'markdown'])
    expect(cards).toEqual(MARKDOWN_CARDS.map((card) => card.nodeType))
  })

  it('@kobato/document/markdown/round-trip CARD_TRANSFORMERS covers exactly the cards that own a transformer', () => {
    const [cards, rest] = partitionCardTypes(transformerSnapshot(CARD_TRANSFORMERS))
    expect(rest).toEqual(['markdown'])
    expect(cards, 'the transformer-owning cards are exactly the fence cards plus image, in declaration order').toEqual(
      TRANSFORMER_CARD_NODE_TYPES,
    )
  })
})
