import type { LexicalNodeJson } from '@kobato/api/floor/lexical/node-catalog'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'

import { KOBATO_HOST_CARD_NODE_TYPES } from '@kobato/api/floor/lexical/node-whitelist'
import { isMemberOf } from '@kobato/api/floor/utils/type-guards'
import { MUSIC_PLAYER_PROJECTION_PLACEHOLDER } from '@kobato/document/headless/cards/music-player'

interface ProjectionStateOptions {
  feed: boolean
  renderableHostCardTypes?: ReadonlySet<string>
}

export function toProjectionState(state: LexicalEditorState, options: ProjectionStateOptions): LexicalEditorState {
  const copy = structuredClone(state)
  copy.root.children = rewriteChildren(copy.root.children, options)
  return copy
}

function rewriteChildren(children: LexicalNodeJson[], options: ProjectionStateOptions): LexicalNodeJson[] {
  const next: LexicalNodeJson[] = []
  for (const child of children) {
    const substituted = substituteHostCard(child, options)
    if (substituted === null) {
      continue
    }
    if ('children' in substituted) {
      substituted.children = rewriteChildren(substituted.children, options)
    }
    if (options.feed) {
      stripArtifacts(substituted)
    }
    next.push(substituted)
  }
  return next
}

function substituteHostCard(node: LexicalNodeJson, options: ProjectionStateOptions): LexicalNodeJson | null {
  if (!isMemberOf(KOBATO_HOST_CARD_NODE_TYPES, node.type)) {
    return node
  }
  if (options.renderableHostCardTypes?.has(node.type) === true) {
    return node
  }
  if (node.type === 'music-player') {
    const label =
      node.name !== undefined && node.name !== ''
        ? `🎵 ${node.name}${node.artist !== undefined && node.artist !== '' ? ` — ${node.artist}` : ''}`
        : MUSIC_PLAYER_PROJECTION_PLACEHOLDER
    return {
      type: 'paragraph',
      version: 1,
      direction: 'ltr',
      format: '',
      indent: 0,
      textFormat: 0,
      children: [
        {
          type: 'extended-text',
          version: 1,
          detail: 0,
          format: 0,
          mode: 'normal',
          style: '',
          text: label,
        },
      ],
    }
  }
  return null
}

function stripArtifacts(node: LexicalNodeJson): void {
  if (node.type === 'math' || node.type === 'math-inline') {
    node.mathml = ''
    node.svg = ''
  } else if (node.type === 'codeblock') {
    node.highlightedHtml = ''
  }
}
