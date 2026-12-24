import type {
  PublishRevisionInput,
  PublishRevisionResult,
  SaveRevisionInput,
  SaveRevisionResult,
} from '@kobato/db/sqlite/operations/content/entity-revision'
import type { EntityType } from '@kobato/db/sqlite/target'
import type { ContentRow } from '@kobato/db/sqlite/types'

import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { areLexicalEditorStatesEquivalent } from '@kobato/document/headless/equivalence'
import { isDeepStrictEqual } from 'node:util'

export type ContentType = EntityType

export type SaveDraftInput = SaveRevisionInput
export type SaveDraftResult = SaveRevisionResult
export type PublishLatestInput = PublishRevisionInput
export type PublishLatestResult = PublishRevisionResult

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
