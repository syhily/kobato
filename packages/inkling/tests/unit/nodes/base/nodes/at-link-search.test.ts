// @vitest-environment node
import type { LexicalEditor, EditorConfig } from 'lexical'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import {
  AtLinkSearchNode,
  $createAtLinkSearchNode,
  $isAtLinkSearchNode,
} from '@kobato/document/nodes/base/nodes/at-link/index'
import { createTestDom } from '@kobato/inkling/tests/utils/render-live'
import { editorTest } from '@kobato/inkling/tests/utils/test-editor'
import { createHeadlessEditor } from '@lexical/headless'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const editorNodes = [AtLinkSearchNode]

describe('AtLinkSearchNode', function () {
  let editor: LexicalEditor

  const config = testFixture<EditorConfig>({ theme: { atLinkSearch: 'multiple classes' } })

  beforeEach(function () {
    editor = createHeadlessEditor({ nodes: editorNodes })

    const { window } = createTestDom('<!doctype html><html><body></body></html>')
    Object.defineProperty(globalThis, 'document', { value: window.document, configurable: true, writable: true })
    Object.defineProperty(globalThis, 'window', { value: window, configurable: true, writable: true })
    Object.defineProperty(globalThis, 'Node', { value: window.Node, configurable: true, writable: true })
  })

  afterEach(function () {
    delete (global as Record<string, unknown>).document
    delete (global as Record<string, unknown>).window
    delete (global as Record<string, unknown>).Node
  })

  it(
    'matches node with $isAtLinkSearchNode',
    editorTest(
      () => editor,
      function () {
        const atLinkSearchNode = $createAtLinkSearchNode()
        expect($isAtLinkSearchNode(atLinkSearchNode)).toBe(true)
      },
    ),
  )

  it(
    'can be constructed with text and placeholder',
    editorTest(
      () => editor,
      function () {
        const atLinkNode = $createAtLinkSearchNode('test', 'placeholder')
        expect(atLinkNode.getTextContent()).toBe('test')
        expect(atLinkNode.getPlaceholder()!).toBe('placeholder')
      },
    ),
  )

  it(
    'can be closed with all data',
    editorTest(
      () => editor,
      function () {
        const atLinkSearch = $createAtLinkSearchNode('test', 'placeholder')
        const atLinkSearchClone = AtLinkSearchNode.clone(atLinkSearch)

        expect(atLinkSearch.__key).toBe(atLinkSearchClone.__key)
        expect(atLinkSearchClone.getTextContent()).toBe('test')
        expect(atLinkSearchClone.getPlaceholder()!).toBe('placeholder')
      },
    ),
  )

  it(
    'exports all data via exportJSON()',
    editorTest(
      () => editor,
      function () {
        const atLinkSearch = $createAtLinkSearchNode('test', 'placeholder')
        expect(atLinkSearch.exportJSON()).toEqual({
          detail: 0,
          format: 0,
          mode: 'normal',
          placeholder: 'placeholder',
          style: '',
          text: 'test',
          type: 'at-link-search',
          version: 1,
        })
      },
    ),
  )

  it(
    'imports all data via importJSON()',
    editorTest(
      () => editor,
      function () {
        const atLinkSearch = AtLinkSearchNode.importJSON(
          testFixture<ReturnType<AtLinkSearchNode['exportJSON']>>({ text: 'test', placeholder: 'placeholder' }),
        )
        expect(atLinkSearch.getTextContent()).toBe('test')
        expect(atLinkSearch.getPlaceholder()!).toBe('placeholder')
      },
    ),
  )

  it(
    'renders using theme classes and default placeholder',
    editorTest(
      () => editor,
      function () {
        const atLinkNode = $createAtLinkSearchNode()
        const dom = atLinkNode.createDOM(config)
        expect(dom.classList.contains('multiple')).toBe(true)
        expect(dom.classList.contains('classes')).toBe(true)
        expect(dom.dataset.placeholder!).toBe('Find a post, tag or author')
      },
    ),
  )

  it(
    'renders without default placeholder if text is present',
    editorTest(
      () => editor,
      function () {
        const atLinkNode = $createAtLinkSearchNode('test')
        const dom = atLinkNode.createDOM(config)
        expect(dom.dataset.placeholder!).toBe('')
      },
    ),
  )

  it(
    'renders with custom placeholder (no text)',
    editorTest(
      () => editor,
      function () {
        const atLinkNode = $createAtLinkSearchNode('', 'custom')
        const dom = atLinkNode.createDOM(config)
        expect(dom.dataset.placeholder!).toBe('custom')
      },
    ),
  )

  it(
    'renders with custom placeholder (with text)',
    editorTest(
      () => editor,
      function () {
        const atLinkNode = $createAtLinkSearchNode('test', 'custom')
        const dom = atLinkNode.createDOM(config)
        expect(dom.dataset.placeholder!).toBe('custom')
      },
    ),
  )

  it(
    'updates to remove default placeholder when text is added',
    editorTest(
      () => editor,
      function () {
        const atLinkNode = $createAtLinkSearchNode()
        const dom = atLinkNode.createDOM(config)
        expect(dom.dataset.placeholder!).toBe('Find a post, tag or author')

        const prevNode = AtLinkSearchNode.clone(atLinkNode)

        atLinkNode.setTextContent('test')
        atLinkNode.updateDOM(prevNode, dom, config)
        expect(dom.dataset.placeholder!).toBe('')
      },
    ),
  )

  it(
    'keeps custom placeholder when text changes',
    editorTest(
      () => editor,
      function () {
        const atLinkNode = $createAtLinkSearchNode('test', 'custom')
        const dom = atLinkNode.createDOM(config)
        expect(dom.dataset.placeholder!).toBe('custom')

        const prevNode = AtLinkSearchNode.clone(atLinkNode)

        atLinkNode.setTextContent('test2')
        atLinkNode.updateDOM(prevNode, dom, config)
        expect(dom.dataset.placeholder!).toBe('custom')
      },
    ),
  )

  it(
    'updates placeholder when text is cleared',
    editorTest(
      () => editor,
      function () {
        const atLinkNode = $createAtLinkSearchNode('test', 'custom')
        const dom = atLinkNode.createDOM(config)
        expect(dom.dataset.placeholder!).toBe('custom')

        const prevNode = AtLinkSearchNode.clone(atLinkNode)

        atLinkNode.setTextContent('')
        atLinkNode.setPlaceholder('updated')
        atLinkNode.updateDOM(prevNode, dom, config)
        expect(dom.dataset.placeholder!).toBe('updated')
      },
    ),
  )

  it(
    'restores the default placeholder when text is cleared and placeholder is null',
    editorTest(
      () => editor,
      function () {
        const atLinkNode = $createAtLinkSearchNode('test')
        const dom = atLinkNode.createDOM(config)
        expect(dom.dataset.placeholder!).toBe('')

        const prevNode = AtLinkSearchNode.clone(atLinkNode)

        atLinkNode.setTextContent('')
        atLinkNode.updateDOM(prevNode, dom, config)
        expect(dom.dataset.placeholder!).toBe('Find a post, tag or author')
      },
    ),
  )

  it(
    'returns an empty element for exportDOM()',
    editorTest(
      () => editor,
      function () {
        const atLinkSearchNode = $createAtLinkSearchNode('test')
        const { element, type } = atLinkSearchNode.exportDOM()

        expect(element).toBeDefined()
        expect(element).not.toBeNull()
        expect(type).toBe('inner')
        expect(element.tagName).toBe('SPAN')
        expect(element.innerHTML).toBe('')
        expect(element.outerHTML).toBe('<span></span>')
      },
    ),
  )

  it(
    'cannot have format',
    editorTest(
      () => editor,
      function () {
        const atLinkSearchNode = $createAtLinkSearchNode()
        expect(atLinkSearchNode.canHaveFormat()).toBe(false)
      },
    ),
  )

  it(
    'can set custom placeholder',
    editorTest(
      () => editor,
      function () {
        const atLinkNode = $createAtLinkSearchNode()
        atLinkNode.setPlaceholder('test')
        expect(atLinkNode.getPlaceholder()!).toBe('test')
      },
    ),
  )

  it(
    'returns contents from .getTextContent()',
    editorTest(
      () => editor,
      function () {
        const atLinkNode = $createAtLinkSearchNode()
        expect(atLinkNode.getTextContent()).toBe('')

        atLinkNode.setTextContent('test')
        expect(atLinkNode.getTextContent()).toBe('test')
      },
    ),
  )

  it(
    'has "element"-like methods',
    editorTest(
      () => editor,
      function () {
        const atLinkNode = $createAtLinkSearchNode()
        expect(atLinkNode.getChildrenSize()).toBe(0)
        expect(atLinkNode.getChildAtIndex()).toBe(null)
      },
    ),
  )
})
