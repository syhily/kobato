import type { SnippetItem } from '@kobato/document/types/host-integration-config'

import { jsonArraySchema, readStorageJson } from '@kobato/api/floor/utils/storage-json'
import { useState } from 'react'

function getSnippetsFromStorage(): SnippetItem[] {
  if (typeof window === 'undefined') {
    return []
  }
  const parsed = readStorageJson(window.localStorage, 'snippets', jsonArraySchema)
  const items: SnippetItem[] = []
  for (const snippet of parsed ?? []) {
    if (
      typeof snippet === 'object' &&
      snippet !== null &&
      !Array.isArray(snippet) &&
      'name' in snippet &&
      typeof snippet.name === 'string' &&
      'value' in snippet &&
      typeof snippet.value === 'string'
    ) {
      items.push({ ...snippet, name: snippet.name, value: snippet.value })
    }
  }
  return items
}

function updateSnippetsInStorage(snippetsArr: SnippetItem[] = []) {
  localStorage.setItem('snippets', JSON.stringify(snippetsArr))
}

export const useSnippets = () => {
  const [snippets, setSnippets] = useState<SnippetItem[]>(getSnippetsFromStorage())

  function createSnippet({ name, value }: SnippetItem) {
    const updatedSnippets = [...snippets]
    const snippetIndexForReplace = snippets.findIndex((item) => item.name === name)
    if (snippetIndexForReplace === -1) {
      updatedSnippets.push({ name, value })
    } else {
      updatedSnippets[snippetIndexForReplace].value = value
    }

    setSnippets(updatedSnippets)
    updateSnippetsInStorage(updatedSnippets)
  }

  function deleteSnippet(snippet: SnippetItem) {
    const updatedSnippets = snippets.filter((item) => item.name !== snippet.name)
    setSnippets(updatedSnippets)
    updateSnippetsInStorage(updatedSnippets)
  }

  return {
    createSnippet,
    deleteSnippet,
    snippets,
  }
}
