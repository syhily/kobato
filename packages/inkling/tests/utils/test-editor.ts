import { registerCardDecorateAdapter } from '@kobato/inkling/nodes/decorate-card'
import { createHeadlessEditor } from '@lexical/headless'
import { createEditor, type LexicalEditor } from 'lexical'
import { onTestFinished } from 'vitest'

type HeadlessEditorArgs = NonNullable<Parameters<typeof createHeadlessEditor>[0]>

type EditorUpdateOptions = Omit<NonNullable<Parameters<LexicalEditor['update']>[1]>, 'onUpdate'>

export interface HeadlessCreateTestEditorOptions {
  nodes?: HeadlessEditorArgs['nodes']
  onError?: (error: Error) => void
  theme?: HeadlessEditorArgs['theme']

  headless: true
}

export interface DomCreateTestEditorOptions {
  nodes?: HeadlessEditorArgs['nodes']
  onError?: (error: Error) => void
  theme?: HeadlessEditorArgs['theme']

  headless?: false
  root?: boolean
}

export type CreateTestEditorOptions = HeadlessCreateTestEditorOptions | DomCreateTestEditorOptions

export function createTestEditor(options: CreateTestEditorOptions = {}) {
  const { nodes = [], onError = () => undefined, theme } = options
  if (options.headless) {
    return createHeadlessEditor({ nodes, onError, theme })
  }
  registerCardDecorateAdapter()
  const editor = createEditor({ namespace: 'test', nodes, onError, theme })
  if (options.root) {
    const rootElement = document.createElement('div')
    document.body.appendChild(rootElement)
    editor.setRootElement(rootElement)
    onTestFinished(() => {
      editor.setRootElement(null)
      rootElement.remove()
    })
  }
  return editor
}

export function updateEditor(
  editor: LexicalEditor,
  updateFn: () => void,
  options?: EditorUpdateOptions,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    editor.update(
      () => {
        try {
          updateFn()
        } catch (error) {
          reject(error)
          throw error
        }
      },
      { ...options, onUpdate: () => resolve() },
    )
  })
}

export function editorTest(getEditor: () => LexicalEditor, testFn: () => void | Promise<void>): () => Promise<void> {
  return function (): Promise<void> {
    return new Promise((resolve, reject) => {
      getEditor().update(() => {
        try {
          const result = testFn()
          Promise.resolve(result).then(resolve).catch(reject)
        } catch (error) {
          reject(error)
        }
      })
    })
  }
}

export function tick(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0)
  })
}

export async function drainEnqueuedUpdates(
  editor: LexicalEditor,
  updateFn: () => void,
  options?: EditorUpdateOptions,
): Promise<void> {
  await updateEditor(editor, updateFn, options)
  await tick()
}
