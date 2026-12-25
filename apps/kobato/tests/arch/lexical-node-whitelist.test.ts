import { commentEditorStateSchema } from '@kobato/api/floor/lexical/comment-schema'
import { COMMENT_NODE_TYPES, FULL_EDITOR_NODE_TYPES } from '@kobato/api/floor/lexical/node-whitelist'
import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { COMMENT_EDITOR_NODES } from '@kobato/document/headless'
import { CARD_WRAPPER_NODES } from '@kobato/document/nodes/cards/card-wrappers'
import { KobatoImageNode } from '@kobato/inkling/host-cards'
import { describe, expect, it } from 'vitest'

import { PAGE_EDITOR_NODES } from '@/ui/editor/page-editor-nodes'

const COMMENT_PROFILE_NODE_TYPES: readonly string[] = COMMENT_NODE_TYPES.filter(
  (type) => type !== 'math' && type !== 'math-inline',
)

function element(type: string, children: unknown[] = [], extra: Record<string, unknown> = {}) {
  return { type, version: 1, children, direction: 'ltr', format: '', indent: 0, ...extra }
}

function textFields(extra: Record<string, unknown> = {}) {
  return { detail: 0, format: 0, mode: 'normal', style: '', text: 'x', ...extra }
}

function state(children: unknown[]) {
  return { root: element('root', children) }
}

const MINIMAL_NODE_FIXTURES: Record<string, () => Record<string, unknown>> = {
  paragraph: () => element('paragraph'),
  linebreak: () => ({ type: 'linebreak', version: 1 }),
  'extended-text': () => ({ type: 'extended-text', version: 1, ...textFields() }),
  'extended-heading': () => element('extended-heading', [], { tag: 'h2' }),
  'extended-quote': () => element('extended-quote'),
  list: () => element('list', [], { listType: 'bullet', start: 1, tag: 'ul' }),
  listitem: () => element('listitem', [], { value: 1 }),
  link: () => element('link', [], { url: 'https://example.com' }),
  autolink: () => element('autolink', [], { url: 'https://example.com' }),
  image: () => ({
    type: 'image',
    version: 1,
    src: '/storage/a.png',
    caption: '',
    title: '',
    alt: '',
    cardWidth: 'regular',
    width: null,
    height: null,
    href: '',
  }),
  codeblock: () => ({ type: 'codeblock', version: 1, code: '', language: '', caption: '', highlightedHtml: '' }),
  math: () => ({ type: 'math', version: 1, tex: '', mathml: '', svg: '' }),
  'math-inline': () => ({ type: 'math-inline', version: 1, tex: '', mathml: '', svg: '' }),
  'footnote-ref': () => ({ type: 'footnote-ref', version: 1, ...textFields(), targetKey: 'fn-1' }),
  footnotedefinition: () => ({
    type: 'footnotedefinition',
    version: 1,
    content: '',
    targetKey: 'fn-1',
    index: 1,
  }),
  horizontalrule: () => ({ type: 'horizontalrule', version: 1 }),
  table: () => element('table'),
  tablerow: () => element('tablerow'),
  tablecell: () => element('tablecell', [], { headerState: 0 }),
  solution: () => ({ type: 'solution', version: 1, content: '' }),
  'two-column': () => ({ type: 'two-column', version: 1, left: '', right: '' }),
  'music-player': () => ({ type: 'music-player', version: 1, playerId: 'p1' }),
}

const sorted = (values: readonly string[]) => [...values].sort()

describe('contract: lexical node whitelist', () => {
  it('covers every full-whitelist type with a minimal fixture', () => {
    expect(sorted(Object.keys(MINIMAL_NODE_FIXTURES))).toEqual(sorted(FULL_EDITOR_NODE_TYPES))
  })

  it('accepts every whitelisted type in the full editing state', () => {
    for (const type of FULL_EDITOR_NODE_TYPES) {
      const node = MINIMAL_NODE_FIXTURES[type]()
      expect(lexicalEditorStateSchema.safeParse(state([node])).success, type).toBe(true)
    }
  })

  it('rejects types outside the full whitelist', () => {
    for (const node of [
      { type: 'text', version: 1, ...textFields() },
      element('heading', [], { tag: 'h1' }),
      element('quote'),
      element('root'),
      { type: 'tab', version: 1, ...textFields() },
      { type: 'tk', version: 1, ...textFields() },
      element('aside'),
      { type: 'musicPlayer', version: 1, playerId: 'p1' },
      { type: 'twoColumn', version: 1 },
    ]) {
      expect(lexicalEditorStateSchema.safeParse(state([node])).success, (node as { type: string }).type).toBe(false)
    }
  })

  it('accepts exactly the comment subset in the comment state', () => {
    for (const type of COMMENT_NODE_TYPES) {
      const node = MINIMAL_NODE_FIXTURES[type]()
      expect(commentEditorStateSchema.safeParse(state([node])).success, type).toBe(true)
    }
    const commentSet = new Set<string>(COMMENT_NODE_TYPES)
    const fullOnly = FULL_EDITOR_NODE_TYPES.filter((type) => !commentSet.has(type))
    expect(fullOnly.length).toBeGreaterThan(0)
    for (const type of fullOnly) {
      const node = MINIMAL_NODE_FIXTURES[type]()
      expect(commentEditorStateSchema.safeParse(state([node])).success, type).toBe(false)
    }
  })

  it('pins the manifests to the whitelist constants', () => {
    const commentWhitelist = new Set<string>(COMMENT_NODE_TYPES)
    for (const type of COMMENT_PROFILE_NODE_TYPES) {
      expect(commentWhitelist.has(type), type).toBe(true)
    }
    expect(COMMENT_PROFILE_NODE_TYPES).not.toContain('math')
    expect(COMMENT_PROFILE_NODE_TYPES).not.toContain('math-inline')
  })

  it('derives the article manifest from the actually-mounted composer nodes', () => {
    type NodeEntry = (() => unknown) | { getType?: () => string; replace?: { getType?: () => string } }
    const shadowed = new Set<string>()
    const classTypes = new Set<string>()
    for (const entry of PAGE_EDITOR_NODES as readonly NodeEntry[]) {
      if (typeof entry === 'object' && entry !== null && typeof entry.replace?.getType === 'function') {
        shadowed.add(entry.replace.getType())
        continue
      }
      const klass = testFixture<{ getType?: () => string }>(entry)
      if (typeof klass.getType === 'function') {
        classTypes.add(klass.getType())
      }
    }
    const mounted = new Set([...classTypes].filter((type) => !shadowed.has(type)))
    expect(mounted.has('aside')).toBe(false)
    mounted.add('paragraph')
    mounted.add('linebreak')
    expect(sorted([...mounted])).toEqual(sorted(FULL_EDITOR_NODE_TYPES))
  })

  it('mounts exactly the whitelisted cards, with KobatoImageNode in place of the assembled image class', () => {
    const whitelisted = new Set<string>(FULL_EDITOR_NODE_TYPES)
    const mounted = new Set<unknown>(PAGE_EDITOR_NODES)
    for (const card of CARD_WRAPPER_NODES) {
      if (card.nodeType === 'image') {
        expect(mounted.has(card.node), 'the assembled image class stays unmounted').toBe(false)
        expect(mounted.has(KobatoImageNode), 'image').toBe(true)
        continue
      }
      expect(mounted.has(card.node), card.nodeType).toBe(whitelisted.has(card.nodeType))
    }
  })

  it('derives the comment manifest from the markdown profile node set', () => {
    type NodeEntry = (() => unknown) | { getType?: () => string; replace?: { getType?: () => string } }
    const shadowed = new Set<string>()
    const classTypes = new Set<string>()
    for (const entry of COMMENT_EDITOR_NODES as readonly NodeEntry[]) {
      if (typeof entry === 'object' && entry !== null && typeof entry.replace?.getType === 'function') {
        shadowed.add(entry.replace.getType())
        continue
      }
      const klass = testFixture<{ getType?: () => string }>(entry)
      if (typeof klass.getType === 'function') {
        classTypes.add(klass.getType())
      }
    }
    const mounted = new Set([...classTypes].filter((type) => !shadowed.has(type)))
    for (const excluded of [
      'aside',
      'heading',
      'extended-heading',
      'table',
      'tablerow',
      'tablecell',
      'math',
      'math-inline',
    ]) {
      expect(mounted.has(excluded), excluded).toBe(false)
    }
    mounted.add('paragraph')
    mounted.add('linebreak')
    expect(sorted([...mounted])).toEqual(sorted(COMMENT_PROFILE_NODE_TYPES))
  })

  it('keeps the comment whitelist a strict subset of the full whitelist', () => {
    const fullSet = new Set<string>(FULL_EDITOR_NODE_TYPES)
    for (const type of COMMENT_NODE_TYPES) {
      expect(fullSet.has(type), type).toBe(true)
    }
  })
})
