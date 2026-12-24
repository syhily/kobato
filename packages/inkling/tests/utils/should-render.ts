import { lexicalStateToHtml, type LexicalStateToHtmlOptions } from '@kobato/document/html/headless-html'
import { expect } from 'vitest'

import { createTestDom } from './render-live'

const dom = createTestDom()

interface ShouldRenderParams {
  input: string
  output: string
  options?: LexicalStateToHtmlOptions
}

function shouldRender({ input, output, options = {} }: ShouldRenderParams) {
  return async function () {
    const defaultOnError = (err: Error) => {
      throw err
    }

    const { nodes, onError, ...renderOptions } = options
    const renderedInput = await lexicalStateToHtml(input, {
      dom,
      nodes,
      onError: onError || defaultOnError,
      ...renderOptions,
    })
    expect(renderedInput).toBe(output)
  }
}

export default shouldRender
