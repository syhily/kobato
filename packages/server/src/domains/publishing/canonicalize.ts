import type { ErrorIssueWire } from '@kobato/api/contracts/primitives'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'

import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { visitLexicalNodes } from '@kobato/api/floor/lexical/walk'
import { SERVER_FILLED_NODE_FIELDS } from '@kobato/document/headless/artifacts'
import { DomainError, descriptorFor, zodIssuesToWire } from '@kobato/server/infra/http/errors'
import { prerenderLexicalEditorState, type LexicalPrerenderPorts } from '@kobato/server/infra/lexical/lexical-prerender'
import z from 'zod'

export async function canonicalizeLexicalEditorState(
  input: unknown,
  ports?: LexicalPrerenderPorts,
): Promise<LexicalEditorState> {
  try {
    const state = lexicalEditorStateSchema.parse(input)
    stripServerFilledFields(state)
    await prerenderLexicalEditorState(state, ports)
    return state
  } catch (error) {
    throw new DomainError('BAD_REQUEST', descriptorFor('content.error.invalidBody'), extractZodIssues(error))
  }
}

function stripServerFilledFields(state: LexicalEditorState): void {
  visitLexicalNodes(state, (node) => {
    const keys = SERVER_FILLED_NODE_FIELDS[node.type]
    if (keys === undefined) {
      return
    }
    if (node.type === 'music-player') {
      if ('name' in node) {
        delete node.name
      }
      delete node.artist
      delete node.cover
      delete node.audioUrl
      delete node.lyric
      return
    }
    if (node.type === 'math' || node.type === 'math-inline') {
      if (keys.includes('mathml')) {
        node.mathml = ''
      }
      if (keys.includes('svg')) {
        node.svg = ''
      }
    } else if (node.type === 'codeblock' && keys.includes('highlightedHtml')) {
      node.highlightedHtml = ''
    }
  })
}

function extractZodIssues(error: unknown): ErrorIssueWire[] | undefined {
  if (!(error instanceof z.ZodError)) {
    return undefined
  }
  return zodIssuesToWire(error.issues)
}
