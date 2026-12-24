import { useDocumentFacts } from './document-facts-context'

export function useDocumentCsrfToken(): string | undefined {
  return useDocumentFacts().csrfToken
}
