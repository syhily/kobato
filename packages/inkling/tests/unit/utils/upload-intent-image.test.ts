import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { ImageNode, $createImageNode, type ImageNodeInstance as ImageNodeType } from '@kobato/document/nodes/ImageNode'
import { imageUploadIntent } from '@kobato/inkling/nodes/upload-intent'
import { tick, updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { createHeadlessEditor } from '@lexical/headless'
import { $getNodeByKey, $getRoot, type LexicalEditor } from 'lexical'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi, type MockedFunction } from 'vitest'

const ink_utils_get_image_dimensions = await import('@kobato/inkling/utils/get-image-dimensions')
const getImageDimensionsSpy = vi
  .spyOn(ink_utils_get_image_dimensions, 'getImageDimensions')
  .mockImplementation(testFixture<typeof ink_utils_get_image_dimensions.getImageDimensions>(vi.fn()))
const getImageDimensions = getImageDimensionsSpy

afterAll(() => {
  vi.restoreAllMocks()
})

describe('imageUploadIntent', () => {
  let editor: LexicalEditor
  let createObjectURLSpy: MockedFunction<typeof globalThis.URL.createObjectURL>
  let revokeObjectURLSpy: MockedFunction<typeof globalThis.URL.revokeObjectURL>

  beforeEach(() => {
    editor = createHeadlessEditor({ nodes: [ImageNode], onError: () => undefined })
    getImageDimensions.mockResolvedValue({ width: 100, height: 200 })
    createObjectURLSpy = vi.spyOn(globalThis.URL, 'createObjectURL').mockReturnValue('blob://image-preview')
    revokeObjectURLSpy = vi.spyOn(globalThis.URL, 'revokeObjectURL').mockImplementation(() => undefined)
  })

  afterEach(() => {
    createObjectURLSpy?.mockRestore()
    revokeObjectURLSpy?.mockRestore()
  })

  async function createImageNodeInEditor(): Promise<string> {
    let nodeKey = ''
    await updateEditor(editor, () => {
      const imageNode = $createImageNode({ src: '' })
      $getRoot().append(imageNode)
      nodeKey = imageNode.getKey()
    })
    return nodeKey
  }

  it('creates an object URL for preview and revokes it after upload succeeds', async () => {
    const file = new File(['image'], 'test.png', { type: 'image/png' })
    const upload = vi.fn().mockResolvedValue([{ url: 'https://example.com/image.png' }])
    const nodeKey = await createImageNodeInEditor()

    await imageUploadIntent({ files: [file], nodeKey, editor, upload })
    await tick()

    expect(createObjectURLSpy).toHaveBeenCalledExactlyOnceWith(file)
    expect(revokeObjectURLSpy).toHaveBeenCalledExactlyOnceWith('blob://image-preview')

    editor.getEditorState().read(() => {
      const imageNode = testFixture<ImageNodeType | null>($getNodeByKey(nodeKey))
      expect(imageNode).not.toBeNull()
      expect(imageNode!.src).toBe('https://example.com/image.png')
      expect(imageNode!.previewSrc).toBeNull()
      expect(imageNode!.width).toBe(100)
      expect(imageNode!.height).toBe(200)
    })
  })

  it('revokes the object URL if the upload rejects', async () => {
    const file = new File(['image'], 'test.png', { type: 'image/png' })
    const upload = vi.fn().mockRejectedValue(new Error('upload failed'))
    const nodeKey = await createImageNodeInEditor()

    await expect(imageUploadIntent({ files: [file], nodeKey, editor, upload })).rejects.toThrow('upload failed')

    expect(createObjectURLSpy).toHaveBeenCalledExactlyOnceWith(file)
    expect(revokeObjectURLSpy).toHaveBeenCalledExactlyOnceWith('blob://image-preview')
  })

  it('revokes the object URL if metadata extraction fails', async () => {
    getImageDimensions.mockRejectedValue(new Error('failed to read dimensions'))
    const file = new File(['image'], 'test.png', { type: 'image/png' })
    const upload = vi.fn().mockResolvedValue([{ url: 'https://example.com/image.png' }])
    const nodeKey = await createImageNodeInEditor()

    await expect(imageUploadIntent({ files: [file], nodeKey, editor, upload })).rejects.toThrow(
      'failed to read dimensions',
    )

    expect(createObjectURLSpy).toHaveBeenCalledExactlyOnceWith(file)
    expect(revokeObjectURLSpy).toHaveBeenCalledExactlyOnceWith('blob://image-preview')
  })
})
