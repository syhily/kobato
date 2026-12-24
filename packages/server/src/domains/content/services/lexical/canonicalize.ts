import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'

import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { visitLexicalNodes } from '@kobato/api/floor/lexical/walk'
import { SERVER_FILLED_NODE_FIELDS } from '@kobato/document/headless/artifacts'

import { DomainError, descriptorFor } from '../../../../infra/http/errors'
import { prerenderLexicalEditorState } from '../../../../infra/lexical/lexical-prerender'
import { extractZodIssues } from './zod-issues'

export async function canonicalizeLexicalEditorState(input: unknown): Promise<LexicalEditorState> {
  try {
    const state = lexicalEditorStateSchema.parse(input)
    stripServerFilledFields(state)
    await prerenderLexicalEditorState(state)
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
    const record = node as Record<string, unknown>
    for (const key of keys) {
      if (node.type === 'music-player') {
        delete record[key]
      } else {
        record[key] = ''
      }
    }
  })
}
