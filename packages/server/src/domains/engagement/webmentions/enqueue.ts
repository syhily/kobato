import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'

import { visitLexicalNodes } from '@kobato/api/floor/lexical/walk'
import { tryParseUrl } from '@kobato/api/floor/utils/safe-url'
import { normalizeForMatch } from '@kobato/server/domains/engagement/webmentions/verify'

export const MAX_OUTBOUND_LINKS_PER_POST = 50

export function extractExternalLinks(body: LexicalEditorState, siteHost: string): string[] {
  const seen = new Set<string>()
  visitLexicalNodes(body, (node) => {
    if (node.type !== 'link' && node.type !== 'autolink') {
      return
    }
    if (seen.size >= MAX_OUTBOUND_LINKS_PER_POST) {
      return
    }
    if (typeof node.url !== 'string') {
      return
    }
    const url = node.url
    const normalized = normalizeForMatch(url)
    if (normalized === null) {
      return
    }
    const host = tryParseUrl(normalized)?.host
    if (host === undefined || host === siteHost) {
      return
    }
    seen.add(normalized)
  })
  return [...seen]
}
