import type { MarkdownHeading } from '@kobato/api/floor/lexical/headings'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'

import { lexicalNodeTextContent, visitLexicalNodes } from '@kobato/api/floor/lexical/walk'
import { toSlug } from '@kobato/api/floor/utils/slug'
import { createHeadingIdTracker as createHeadingSlugTracker } from '@kobato/document/utils/heading-id-tracker'

export interface CollectHeadingsOptions {
  toSlug?: (text: string) => string
}

export function collectLexicalHeadings(
  state: LexicalEditorState,
  options: CollectHeadingsOptions = {},
): MarkdownHeading[] {
  const track = createHeadingSlugTracker()
  const toSlugText = options.toSlug ?? toSlug
  const out: MarkdownHeading[] = []
  visitLexicalNodes(state, (node) => {
    if (node.type !== 'extended-heading') {
      return
    }
    const tag = node.tag
    const depth = typeof tag === 'string' && tag.length === 2 ? Number(tag[1]) : Number.NaN
    const rawText = lexicalNodeTextContent(node)
    const slug = track(toSlugText(rawText))
    const text = rawText.trim()
    if (!Number.isInteger(depth) || depth < 1 || depth > 6 || text.length === 0) {
      return
    }
    out.push({ depth, text, slug })
  })
  return out
}

export function collectLexicalImageStoragePaths(state: LexicalEditorState): string[] {
  const paths = new Set<string>()
  visitLexicalNodes(state, (node) => {
    if (node.type !== 'image') {
      return
    }
    const storagePath = node.storagePath
    if (typeof storagePath === 'string' && storagePath !== '') {
      paths.add(storagePath)
    }
  })
  return Array.from(paths)
}

export function collectLexicalMusicPlayerIds(state: LexicalEditorState): string[] {
  const ids = new Set<string>()
  visitLexicalNodes(state, (node) => {
    if (node.type !== 'music-player') {
      return
    }
    const playerId = node.playerId
    if (typeof playerId === 'string' && playerId !== '') {
      ids.add(playerId)
    }
  })
  return Array.from(ids)
}
