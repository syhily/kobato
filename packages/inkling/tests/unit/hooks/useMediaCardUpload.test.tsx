import type { ImageNodeInstance } from '@kobato/document/nodes/ImageNode'

import { generateDecoratorNode } from '@kobato/document/nodes/base/generate-decorator-node'
import { defineCard } from '@kobato/document/nodes/cards/host-cards'
import { $isImageNode } from '@kobato/document/nodes/ImageNode'
import { useMediaCardUpload, type UseMediaCardUploadOptions } from '@kobato/inkling/hooks/useMediaCardUpload'
import { renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
import { tick } from '@kobato/inkling/tests/utils/test-editor'
import { act } from '@testing-library/react'
import { $getRoot, type LexicalNode } from 'lexical'
import { describe, expect, it, vi } from 'vitest'

const uploadScratch = defineCard({
  nodeType: 'uploadScratch',
  baseNode: generateDecoratorNode({
    nodeType: 'uploadScratch',
    properties: [{ name: 'triggerFileDialog', default: false }] as const,
  }),
  insert: {},
  toolbarLabel: 'upload-scratch',
  render: () => null,
})

type UploadScratchNode = LexicalNode & { triggerFileDialog: boolean }

function $isUploadScratchNode(node: unknown): node is UploadScratchNode {
  return node instanceof uploadScratch.node
}

function Harness({ nodeKey, guard }: { nodeKey: string; guard: (node: unknown) => node is LexicalNode }) {
  const { fileInputRef } = useMediaCardUpload({
    kind: 'image',
    nodeKey,
    guard,
    triggerFileDialog: true,
    onFiles: vi.fn(),
  })
  return <input type="file" data-testid="upload-input" ref={fileInputRef} />
}

function readTriggerFlag(kit: ComposerKit): boolean | undefined {
  return kit.editor.getEditorState().read(() => {
    const node = $getRoot().getFirstChildOrThrow()
    return $isUploadScratchNode(node) ? node.triggerFileDialog : undefined
  })
}

async function mountUploadHarness(guard: (node: unknown) => node is LexicalNode) {
  const kit = await renderInComposer({ nodes: [...TEST_COMPOSER_NODES, uploadScratch.node] })
  const nodeKey = await kit.addCard(() => new uploadScratch.node({ triggerFileDialog: true }))
  kit.render(<Harness nodeKey={nodeKey} guard={guard} />)
  const input = document.querySelector<HTMLInputElement>('[data-testid="upload-input"]')
  if (!input) {
    throw new Error('expected the harness to render its file input')
  }
  const clickSpy = vi.spyOn(input, 'click')
  return { kit, clickSpy }
}

describe('useMediaCardUpload', () => {
  it('opens the picker and clears the node flag through the matching guard', async () => {
    const { kit, clickSpy } = await mountUploadHarness($isUploadScratchNode)

    await act(async () => {
      await tick()
    })

    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(readTriggerFlag(kit)).toBe(false)
  })

  it('leaves the node flag alone when the guard does not match the node', async () => {
    const { kit, clickSpy } = await mountUploadHarness($isImageNode)

    await act(async () => {
      await tick()
    })

    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(readTriggerFlag(kit)).toBe(true)
  })

  it('types the options guard as a type predicate, not a boolean guard (audit §4-6)', () => {
    const booleanGuard = (node: unknown) => node !== null
    const options: UseMediaCardUploadOptions<ImageNodeInstance> = {
      kind: 'image',
      nodeKey: 'key',
      // @ts-expect-error -- a boolean guard never narrows; the options boundary only accepts real predicates
      guard: booleanGuard,
      onFiles: vi.fn(),
    }
    expect(options.guard).toBe(booleanGuard)
  })
})
