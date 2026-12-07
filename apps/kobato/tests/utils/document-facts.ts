import type { DocumentFacts } from '@kobato/sdk/document/document-facts-context'

import { uiMessagesZhCN } from '@kobato/api/floor/i18n/messages/ui/zh-CN'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'

export const TEST_DOCUMENT_FACTS: DocumentFacts = {
  locale: 'zh-CN',
  messages: uiMessagesZhCN,
  revision: 'boot-1:0000000001',
  theme: null,
  fonts: null,
  settings: TEST_BLOG_SETTINGS_BUNDLE,
  csrfToken: 'csrf-token',
}

export function documentFactsFor(overrides: Partial<DocumentFacts> = {}): DocumentFacts {
  return { ...TEST_DOCUMENT_FACTS, ...overrides }
}
