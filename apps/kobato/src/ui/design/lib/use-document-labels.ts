import type { DocumentLabels } from '@/ui/design/lib/document-facts-context'

import { useDocumentFacts } from '@/ui/design/lib/document-facts-context'

export function useDocumentLabels(): DocumentLabels | undefined {
  return useDocumentFacts().labels
}
