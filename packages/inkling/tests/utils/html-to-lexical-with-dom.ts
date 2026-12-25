import type { htmlToLexicalOptions } from '@kobato/document/html/html-to-lexical/html-to-lexical'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { htmlToLexical as importWithDom } from '@kobato/document/html/html-to-lexical/html-to-lexical'
import { createTestDom } from '@kobato/inkling/tests/utils/render-live'

const dom = createTestDom()

export function htmlToLexical(html: string, options?: Omit<htmlToLexicalOptions, 'dom'>) {
  const state = importWithDom(html, { ...options, dom })
  return testFixture<ReturnType<typeof importWithDom>>(JSON.parse(JSON.stringify(state)))
}
