import type { ContentRow } from '@kobato/db/sqlite/types'

import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { areLexicalEditorStatesEquivalent } from '@kobato/document/headless/equivalence'
import { isDeepStrictEqual } from 'node:util'

import type { BodyProjections } from '../../../infra/lexical/lexical-projection'

export type ContentType = 'page' | 'post'

export interface SaveDraftInput {
  ownerId: number
  body: unknown
  imageSources: string[]
  headings: unknown
  projections?: BodyProjections | null
  authorId: number | null
  expectedClientRevisionToken?: string | null
  force?: boolean
}

export type SaveDraftResult =
  | { status: 'saved'; row: ContentRow }
  | { status: 'conflict'; latest: ContentRow; expectedToken: string }

export interface PublishLatestInput extends SaveDraftInput {
  publishedAt?: Date
}

export type PublishLatestResult =
  | { status: 'published'; row: ContentRow }
  | { status: 'conflict'; latest: ContentRow; expectedToken: string }

export function isEquivalentToPublishedLatest(
  latest: ContentRow | undefined,
  input: Pick<SaveDraftInput, 'body' | 'imageSources' | 'headings'>,
): latest is ContentRow {
  if (latest?.status !== 'published') {
    return false
  }
  const inputBody = lexicalEditorStateSchema.safeParse(input.body)
  const latestBody = lexicalEditorStateSchema.safeParse(latest.body)
  return (
    inputBody.success &&
    latestBody.success &&
    areLexicalEditorStatesEquivalent(inputBody.data, latestBody.data) &&
    isDeepStrictEqual(input.imageSources, latest.imageSources) &&
    isDeepStrictEqual(input.headings, latest.headings)
  )
}
