import { useDocumentFacts } from '@kobato/sdk/document/document-facts-context'

export function useDocumentCsrfToken(): string | undefined {
  return useDocumentFacts().csrfToken
}
