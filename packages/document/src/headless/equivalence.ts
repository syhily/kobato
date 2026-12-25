import type { LexicalNodeJson } from '@kobato/api/floor/lexical/node-catalog'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'

import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { SERVER_FILLED_NODE_FIELDS } from '@kobato/document/headless/artifacts'

type Json = string | number | boolean | null | { [k: string]: Json } | Json[]

function semanticJson(value: unknown): Json {
  if (Array.isArray(value)) {
    return value.map(semanticJson)
  }
  if (isRecord(value)) {
    const dropped = typeof value.type === 'string' ? SERVER_FILLED_NODE_FIELDS[value.type] : undefined
    const out: { [k: string]: Json } = {}
    for (const key of Object.keys(value).sort()) {
      if (dropped?.includes(key) === true) {
        continue
      }
      out[key] = semanticJson(value[key])
    }
    return out
  }
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || value === null
    ? value
    : null
}

export function lexicalEditorStateFingerprint(state: LexicalEditorState): string {
  return JSON.stringify(semanticJson(state))
}

export function lexicalNodeFingerprint(node: LexicalNodeJson): string {
  return JSON.stringify(semanticJson(node))
}

export function areLexicalEditorStatesEquivalent(left: LexicalEditorState, right: LexicalEditorState): boolean {
  return lexicalEditorStateFingerprint(left) === lexicalEditorStateFingerprint(right)
}

export function isEquivalentPublishedContent<
  TRow extends { status: string; body: unknown; imageSources: unknown; headings: unknown },
>(
  latest: TRow | undefined,
  input: { body: unknown; imageSources: unknown; headings: unknown },
): latest is TRow & { status: 'published' } {
  if (latest?.status !== 'published') {
    return false
  }
  const inputBody = lexicalEditorStateSchema.safeParse(input.body)
  const latestBody = lexicalEditorStateSchema.safeParse(latest.body)
  return (
    inputBody.success &&
    latestBody.success &&
    areLexicalEditorStatesEquivalent(inputBody.data, latestBody.data) &&
    JSON.stringify(semanticJson(input.imageSources)) === JSON.stringify(semanticJson(latest.imageSources)) &&
    JSON.stringify(semanticJson(input.headings)) === JSON.stringify(semanticJson(latest.headings))
  )
}
