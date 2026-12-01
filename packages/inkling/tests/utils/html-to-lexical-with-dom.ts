import type { htmlToLexicalOptions } from '@kobato/document/html/html-to-lexical/html-to-lexical'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { htmlToLexical as importWithDom } from '@kobato/document/html/html-to-lexical/html-to-lexical'
import { createTestDom } from '@kobato/inkling/tests/utils/render-live'

const dom = createTestDom()

export function htmlToLexical(html: string, options?: Omit<htmlToLexicalOptions, 'dom'>) {
  const state = importWithDom(html, { ...options, dom })
  return unsafeCast<ReturnType<typeof importWithDom>>(JSON.parse(JSON.stringify(state)))
}
