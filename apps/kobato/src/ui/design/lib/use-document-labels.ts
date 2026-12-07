import type { DocumentLabels } from '@kobato/sdk/document/document-facts-context'

import { useDocumentFacts } from '@kobato/sdk/document/document-facts-context'

export function useDocumentLabels(): DocumentLabels | undefined {
  return useDocumentFacts().labels
}
