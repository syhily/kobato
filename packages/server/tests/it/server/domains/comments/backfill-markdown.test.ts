import type { Mock } from 'vitest'

import { sqliteOf } from '@kobato/db/sqlite/database'
import { updateCommentBodyIfUnchanged } from '@kobato/db/sqlite/operations/engagement/comment'
import { comment } from '@kobato/db/sqlite/schema/comment'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Logger } from '../../../../../src/infra/logger'

import { clearAllTables, getTestDb } from '../../../../utils/integration-db'

vi.mock('../../../../../src/domains/comments/services/comment-body', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../../../src/domains/comments/services/comment-body')>()
  return {
    ...original,
    toCommentMarkdown: vi.fn((body: string): string => original.toCommentMarkdown(body)),
  }
})

const { backfillCommentMarkdown } = await import('../../../../../src/domains/comments/services/backfill-markdown')
const commentBody = await import('../../../../../src/domains/comments/services/comment-body')

const db = getTestDb()

const LEGACY_BODY = JSON.stringify({
  root: {
    type: 'root',
    version: 1,
    direction: 'ltr',
    format: '',
    indent: 0,
    children: [
      {
        type: 'paragraph',
        version: 1,
        direction: 'ltr',
        format: '',
        indent: 0,
        textFormat: 0,
        textStyle: '',
        children: [
          { type: 'extended-text', version: 1, detail: 0, format: 1, mode: 'normal', style: '', text: 'legacy' },
        ],
      },
    ],
  },
})

type LogFn = (message: string, context?: Record<string, unknown>) => void

function makeLogger(): Logger & { info: Mock<LogFn>; error: Mock<LogFn> } {
  return {
    debug: vi.fn<LogFn>(),
    info: vi.fn<LogFn>(),
    warn: vi.fn<LogFn>(),
    error: vi.fn<LogFn>(),
    fatal: vi.fn<LogFn>(),
    child: vi.fn(),
    withScope: vi.fn(),
  }
}

async function seedComment(body: string, content = '<p>hello</p>'): Promise<number> {
  const rows = await sqliteOf(db)
    .insert(comment)
    .values({ type: 'post', ownerId: 1, userId: 1, body, content, rid: 0, rootId: 0, isPending: false })
    .returning({ id: comment.id })
  return rows[0]!.id
}

async function readBody(id: number): Promise<{ body: string; content: string | null }> {
  const rows = await sqliteOf(db)
    .select({ body: comment.body, content: comment.content })
    .from(comment)
    .where(eq(comment.id, id))
  return rows[0]!
}

beforeEach(async () => {
  await clearAllTables(db)
  vi.stubEnv('VITEST', 'false')
  vi.clearAllMocks()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('backfillCommentMarkdown', () => {
  it('is skipped under vitest', async () => {
    vi.stubEnv('VITEST', 'true')
    const id = await seedComment(LEGACY_BODY, '<p>legacy</p>')

    await backfillCommentMarkdown(db, makeLogger())

    const awaited1 = await readBody(id)
    expect(awaited1.body).toBe(LEGACY_BODY)
  })

  it('converts legacy rows to markdown and never touches content or markdown rows', async () => {
    const legacyId = await seedComment(LEGACY_BODY, '<p><strong>legacy</strong></p>')
    const markdownId = await seedComment('already **markdown**', '<p>already <strong>markdown</strong></p>')
    const log = makeLogger()

    await backfillCommentMarkdown(db, log)

    expect(await readBody(legacyId)).toEqual({ body: '**legacy**', content: '<p><strong>legacy</strong></p>' })
    expect(await readBody(markdownId)).toEqual({
      body: 'already **markdown**',
      content: '<p>already <strong>markdown</strong></p>',
    })
    expect(log.info).toHaveBeenCalledWith('Comment body markdown backfill finished', { converted: 1 })
    expect(log.error).not.toHaveBeenCalled()
  })

  it('is idempotent — a second run converts nothing', async () => {
    const id = await seedComment(LEGACY_BODY, '<p>legacy</p>')
    const log = makeLogger()

    await backfillCommentMarkdown(db, log)
    await backfillCommentMarkdown(db, log)

    const awaited2 = await readBody(id)
    expect(awaited2.body).toBe('**legacy**')
    expect(log.info).toHaveBeenLastCalledWith('Comment body markdown backfill finished', { converted: 0 })
  })

  it('does not overwrite a body that changed between the page read and the update', async () => {
    const id = await seedComment(LEGACY_BODY, '<p>legacy</p>')
    vi.mocked(commentBody.toCommentMarkdown).mockImplementationOnce((body: string): string => {
      void updateCommentBodyIfUnchanged(db, id, body, 'concurrent **edit**')
      return '**legacy**'
    })
    const log = makeLogger()

    await backfillCommentMarkdown(db, log)

    expect(await readBody(id)).toEqual({ body: 'concurrent **edit**', content: '<p>legacy</p>' })
    expect(log.info).toHaveBeenCalledWith('Comment body markdown backfill finished', { converted: 0 })
  })
})
