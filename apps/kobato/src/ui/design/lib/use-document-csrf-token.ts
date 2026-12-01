import { useDocumentFacts } from '@/ui/design/lib/document-facts-context'

export function useDocumentCsrfToken(): string | undefined {
  return useDocumentFacts().csrfToken
}
