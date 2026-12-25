import type { ElementTransformer, MultilineElementTransformer } from '@lexical/markdown'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { CARD_MARKDOWN_DECLARATIONS } from '@kobato/document/nodes/cards/card-markdown-transformers'
import { createHeadlessEditor } from '@lexical/headless'
import { $getRoot, type Klass, type LexicalEditor, type LexicalNode } from 'lexical'
import { describe, expect, it } from 'vitest'

const LEXICAL_INTERNALS = new Set(['getLatest'])

type WrapperClass = (new () => LexicalNode) & { getPropertyDefaults(): Record<string, unknown> }

function createEditorWithNode(nodeClass: WrapperClass): { editor: LexicalEditor; node: LexicalNode } {
  const editor = createHeadlessEditor({
    nodes: [testFixture<Klass<LexicalNode>>(nodeClass)],
    onError: (error) => {
      throw error
    },
  })
  let node!: LexicalNode
  editor.update(() => {
    node = new nodeClass()
    $getRoot().append(node)
  })
  return { editor, node }
}

function recordExportReads(node: LexicalNode, transformer: ElementTransformer): string[] {
  const reads: string[] = []
  const proxy = new Proxy(node, {
    get(target, property, receiver) {
      if (typeof property === 'string') {
        reads.push(property)
      }
      return testFixture<unknown>(Reflect.get(target, property, receiver))
    },
  })
  transformer.export(proxy, () => '')
  return reads.filter((read) => !read.startsWith('__') && !LEXICAL_INTERNALS.has(read))
}

function collectStrings(value: unknown, into: string[] = []): string[] {
  if (typeof value === 'string') {
    into.push(value)
  } else if (Array.isArray(value)) {
    value.forEach((entry) => collectStrings(entry, into))
  } else if (value !== null && typeof value === 'object') {
    Object.values(value).forEach((entry) => collectStrings(entry, into))
  }
  return into
}

function parseFenceBody(exported: string): Record<string, unknown> {
  const body = exported.split('\n').slice(1, -1).join('\n')
  return testFixture<Record<string, unknown>>(JSON.parse(body))
}

const cardsWithTransformers = CARD_MARKDOWN_DECLARATIONS.filter((card) => card.markdownTransformer)

describe('card markdown transformer field vocabulary', function () {
  it('every markdown-eligible card has a transformer or a named exemption', function () {
    CARD_MARKDOWN_DECLARATIONS.forEach((card) => {
      const markdown = 'markdown' in card ? card.markdown : undefined
      if (markdown === undefined) {
        return
      }
      expect(
        card.markdownTransformer !== undefined || markdown.kind === 'exempt',
        `${card.nodeType} is markdown-eligible but has neither a card transformer nor a named exemption`,
      ).toBe(true)
    })
  })

  cardsWithTransformers.forEach((card) => {
    const nodeClass = testFixture<WrapperClass>(card.node)
    const transformer = testFixture<ElementTransformer>(card.markdownTransformer)
    const declaredProperties = new Set(Object.keys(nodeClass.getPropertyDefaults()))

    describe(card.nodeType, function () {
      it('export reads only declared properties', function () {
        const { editor, node } = createEditorWithNode(nodeClass)
        const reads = editor.read(() => recordExportReads(node, transformer))
        reads.forEach((read) => {
          expect(
            declaredProperties.has(read),
            `${card.nodeType} transformer reads '${read}', which is not a declared property`,
          ).toBe(true)
        })
      })

      if (!('regExpStart' in transformer)) {
        return
      }
      const fenceTransformer = testFixture<
        MultilineElementTransformer & {
          export: NonNullable<MultilineElementTransformer['export']>
        }
      >(transformer)

      it('import lands every fence field in the serialized node', function () {
        const { editor, node } = createEditorWithNode(nodeClass)
        const exported = editor.read(() => fenceTransformer.export(node, () => ''))
        const defaultData = parseFenceBody(testFixture<string>(exported))

        Object.keys(defaultData).forEach((field) => {
          const sentinel = `drift-sentinel-${field}`
          const value = Array.isArray(defaultData[field]) ? [{ src: sentinel }] : sentinel
          const data = { ...defaultData, [field]: value }

          editor.update(() => {
            fenceTransformer.replace(
              $getRoot(),
              [],
              testFixture<RegExpMatchArray>([]),
              testFixture<RegExpMatchArray>([]),
              [JSON.stringify(data)],
              false,
            )
          })

          const created = editor.read(() => $getRoot().getLastChild())
          expect(created, `${card.nodeType} fence import did not append a node`).not.toBeNull()
          const json = editor.read(() => testFixture<LexicalNode>(created).exportJSON())
          expect(
            collectStrings(json),
            `${card.nodeType} fence field '${field}' did not survive into the node's exportJSON`,
          ).toContain(sentinel)
        })
      })

      it('import leaves no live nested editor on the created node', function () {
        const { editor, node } = createEditorWithNode(nodeClass)
        const exported = editor.read(() => fenceTransformer.export(node, () => ''))
        const defaultData = parseFenceBody(testFixture<string>(exported))

        editor.update(() => {
          fenceTransformer.replace(
            $getRoot(),
            [],
            testFixture<RegExpMatchArray>([]),
            testFixture<RegExpMatchArray>([]),
            [JSON.stringify(defaultData)],
            false,
          )
        })

        const created = editor.read(() => $getRoot().getLastChild())
        expect(created, `${card.nodeType} fence import did not append a node`).not.toBeNull()

        const specs =
          testFixture<{ nestedEditors?: readonly { name: string }[] }>(testFixture<LexicalNode>(created).constructor)
            .nestedEditors ?? []
        specs.forEach((spec) => {
          expect(
            testFixture<Record<string, unknown>>(created)[`__${spec.name}`],
            `${card.nodeType} fence import left a live '__${spec.name}' nested editor on the created node`,
          ).toBeNull()
        })
      })
    })
  })

  it('enforces each fence declaration Zod schema on import instead of trusting raw JSON keys', function () {
    for (const card of cardsWithTransformers) {
      const markdown = 'markdown' in card ? card.markdown : undefined
      if (markdown?.kind !== 'fence') {
        continue
      }
      const transformer = testFixture<MultilineElementTransformer>(card.markdownTransformer)
      const { editor } = createEditorWithNode(testFixture<WrapperClass>(testFixture<WrapperClass>(card.node)))
      expect(() => {
        editor.update(
          () => {
            transformer.replace(
              $getRoot(),
              [],
              testFixture<RegExpMatchArray>([]),
              testFixture<RegExpMatchArray>([]),
              ['{"unexpected": true}'],
              false,
            )
          },
          { discrete: true },
        )
      }).toThrow(TypeError)
    }
  })
})
