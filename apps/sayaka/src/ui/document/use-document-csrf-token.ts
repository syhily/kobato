import { useDocumentFacts } from '@/ui/document/document-facts-context'

export function useDocumentCsrfToken(): string | undefined {
  return useDocumentFacts().csrfToken
}
