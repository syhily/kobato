import type { ContentRow } from '@kobato/db/sqlite/types'
import type { ForceOverwriteEntry, RevisionLifecycle } from '@kobato/server/domains/publishing/lifecycle'

import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { post as postMetaTable } from '@kobato/db/sqlite/schema/post'
import { DomainError, rawMessageDescriptor } from '@kobato/server/infra/http/errors'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import {
  emptyLexicalBody,
  lexicalBodyWith,
  lexicalHeading,
  lexicalImage,
  lexicalMusicPlayer,
  lexicalParagraph,
  stubMusicResolver,
} from '@kobato/server/tests/utils/lexical'
import { adminActor } from '@kobato/server/tests/utils/session'
import { asc, eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const ADMIN_ACTOR = adminActor()

import { findLatestRevision as realFindLatestRevision } from '@kobato/db/sqlite/operations/content/entity-revision'
import { computeBodyProjections as realComputeBodyProjections } from '@kobato/server/infra/lexical/lexical-projection'

const syncLibraryImagesSpy = vi.fn(async () => undefined)
const findLatestRevisionSpy = vi.fn(realFindLatestRevision)
const computeProjectionsSpy = vi.fn(realComputeBodyProjections)
const BODY_EFFECTS = {
  syncLibraryImages: syncLibraryImagesSpy,
  findLatestRevision: findLatestRevisionSpy,
  computeProjections: computeProjectionsSpy,
}

const { loadDraftPreviewBySlug, saveBody } = await import('@kobato/server/domains/publishing/lifecycle')
const { canonicalizeLexicalEditorState } = await import('@kobato/server/domains/publishing/canonicalize')

const db = getTestDb()

interface FakeMeta {
  id: number
  publishedRevisionId: number | null
}

interface FakePreview {
  id: string
}

function makeAdapter(meta: FakeMeta | null) {
  const recordForceOverwrite = vi.fn()
  const afterPublish = vi.fn(async () => undefined)
  const adapter: RevisionLifecycle<FakeMeta, FakePreview> = {
    entityType: 'post',
    findMetaById: () => meta,
    findPublicMetaBySlug: () => meta,
    assertAccess(found: FakeMeta | null): asserts found is FakeMeta {
      if (found === null) {
        throw new DomainError('NOT_FOUND', rawMessageDescriptor('missing'))
      }
    },
    canPreviewDraft: () => true,
    projectPreview: (m) => ({ id: m.id.toString() }),
    recordForceOverwrite,
    afterPublish,
  }
  return { adapter, recordForceOverwrite, afterPublish }
}

const VALID_BODY = lexicalBodyWith([lexicalParagraph('Hello world')])
const NO_MUSIC = stubMusicResolver()

beforeEach(async () => {
  await clearAllTables(db)
  vi.clearAllMocks()
  syncLibraryImagesSpy.mockImplementation(async () => undefined)
  findLatestRevisionSpy.mockImplementation(realFindLatestRevision)
  computeProjectionsSpy.mockImplementation(realComputeBodyProjections)
})

async function seedPost(): Promise<typeof postMetaTable.$inferSelect> {
  const rows = await db
    .insert(postMetaTable)
    .values({ slug: `post-${Math.random().toString(36).slice(2)}`, title: 'Test', published: false })
    .returning()
  return rows[0]
}

async function seedRevision(
  ownerId: number,
  overrides: Partial<typeof contentTable.$inferInsert> = {},
): Promise<ContentRow> {
  const rows = await db
    .insert(contentTable)
    .values({
      type: 'post',
      ownerId,
      revisionNo: 1,
      status: 'published',
      body: emptyLexicalBody(),
      imageSources: [],
      headings: [],
      ...overrides,
    })
    .returning()
  return rows[0]
}

async function revisionsOf(ownerId: number): Promise<ContentRow[]> {
  return db.select().from(contentTable).where(eq(contentTable.ownerId, ownerId)).orderBy(asc(contentTable.revisionNo))
}

async function allRevisions(): Promise<ContentRow[]> {
  return db.select().from(contentTable)
}

describe('content/lifecycle — saveBody validation', () => {
  it('rejects a malformed body with BAD_REQUEST before touching the repo', async () => {
    const { adapter } = makeAdapter({ id: 1, publishedRevisionId: null })
    await expect(
      saveBody(
        db,
        adapter,
        {
          settings: getBlogSettingsBundleSync(),
          entityId: 1,
          body: lexicalBodyWith([{ type: 'nope', version: 1, children: [], direction: 'ltr', format: '', indent: 0 }]),
          authorId: null,
          resolveMusicEmbeds: NO_MUSIC,
        },
        'draft',
        ADMIN_ACTOR,
        BODY_EFFECTS,
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' })
    expect(await allRevisions()).toHaveLength(0)
  })

  it('propagates the adapter access gate (missing meta → NOT_FOUND)', async () => {
    const { adapter } = makeAdapter(null)
    await expect(
      saveBody(
        db,
        adapter,
        {
          settings: getBlogSettingsBundleSync(),
          entityId: 1,
          body: VALID_BODY,
          authorId: null,
          resolveMusicEmbeds: NO_MUSIC,
        },
        'draft',
        ADMIN_ACTOR,
        BODY_EFFECTS,
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(await allRevisions()).toHaveLength(0)
  })

  it('maps a meta row that vanished before the save to the typed not-found descriptor', async () => {
    const { adapter } = makeAdapter({ id: 424242, publishedRevisionId: null })

    await expect(
      saveBody(
        db,
        adapter,
        {
          settings: getBlogSettingsBundleSync(),
          entityId: 424242,
          body: VALID_BODY,
          authorId: null,
          resolveMusicEmbeds: NO_MUSIC,
        },
        'draft',
        ADMIN_ACTOR,
        BODY_EFFECTS,
      ),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      descriptor: { messageKey: 'content.error.entityNotFound', params: { entity: 'post' } },
    })
    expect(await allRevisions()).toHaveLength(0)
  })
})

describe('content/lifecycle — saveBody degraded sync', () => {
  it('continues with a warning when the image-library sync fails', async () => {
    const meta = await seedPost()
    const { adapter } = makeAdapter({ id: meta.id, publishedRevisionId: null })
    syncLibraryImagesSpy.mockRejectedValueOnce(new Error('boom'))

    const result = await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        authorId: null,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'draft',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    expect(result.status).toBe('saved')
    expect(result.warningDescriptors?.map((d) => d.messageKey)).toEqual(['content.warning.imageSyncFailed'])
    const rows = await revisionsOf(meta.id)
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe('draft')
    expect(rows[0].revisionNo).toBe(1)
  })
})

describe('content/lifecycle — saveBody force overwrite', () => {
  it('records the overwrite against the latest revision when tokens mismatch', async () => {
    const meta = await seedPost()
    const overwritten = await seedRevision(meta.id, {
      revisionNo: 9,
      status: 'published',
      clientRevisionToken: 'server-side-newer',
    })
    const { adapter, recordForceOverwrite } = makeAdapter({ id: meta.id, publishedRevisionId: overwritten.id })

    await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        authorId: 42,
        expectedClientRevisionToken: 'client-thought-this',
        force: true,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'draft',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    expect(recordForceOverwrite).toHaveBeenCalledTimes(1)
    const entry = testFixture<ForceOverwriteEntry<FakeMeta>>(recordForceOverwrite.mock.calls[0][0])
    expect(entry.mode).toBe('draft')
    expect(entry.authorId).toBe(42)
    expect(entry.meta.id).toBe(meta.id)
    expect(entry.overwritten.id).toBe(overwritten.id)
    expect(entry.overwritten.clientRevisionToken).toBe('server-side-newer')
    expect(entry.expectedClientRevisionToken).toBe('client-thought-this')

    const rows = await revisionsOf(meta.id)
    expect(rows).toHaveLength(2)
    const latest = rows[1]
    expect(latest.status).toBe('draft')
    expect(latest.revisionNo).toBe(10)
    expect(latest.authorId).toBe(42)
    expect(entry.resultRow.id).toBe(latest.id)
  })

  it('skips the overwrite record when the expected token matches the latest revision', async () => {
    const meta = await seedPost()
    await seedRevision(meta.id, { status: 'published', clientRevisionToken: 'aligned-token' })
    const { adapter, recordForceOverwrite } = makeAdapter({ id: meta.id, publishedRevisionId: null })

    await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        authorId: null,
        expectedClientRevisionToken: 'aligned-token',
        force: true,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'draft',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    expect(recordForceOverwrite).not.toHaveBeenCalled()
    const rows = await revisionsOf(meta.id)
    expect(rows).toHaveLength(2)
    expect(rows[1].status).toBe('draft')
  })

  it('propagates a revision-read failure on the force path instead of silently dropping audit context', async () => {
    const meta = await seedPost()
    await seedRevision(meta.id, { status: 'published', clientRevisionToken: 'server-token' })
    const { adapter, recordForceOverwrite } = makeAdapter({ id: meta.id, publishedRevisionId: null })
    findLatestRevisionSpy.mockRejectedValueOnce(new Error('transient read failure'))

    await expect(
      saveBody(
        db,
        adapter,
        {
          settings: getBlogSettingsBundleSync(),
          entityId: meta.id,
          body: VALID_BODY,
          authorId: 42,
          force: true,
          resolveMusicEmbeds: NO_MUSIC,
        },
        'draft',
        ADMIN_ACTOR,
        BODY_EFFECTS,
      ),
    ).rejects.toThrow('transient read failure')

    expect(await revisionsOf(meta.id)).toHaveLength(1)
    expect(recordForceOverwrite).not.toHaveBeenCalled()
  })
})

describe('content/lifecycle — saveBody result projection', () => {
  it('passes a repo conflict through with the latest revision DTO', async () => {
    const meta = await seedPost()
    const latest = await seedRevision(meta.id, {
      revisionNo: 5,
      status: 'draft',
      clientRevisionToken: '11111111-2222-3333-4444-555555555555',
    })
    const { adapter, recordForceOverwrite, afterPublish } = makeAdapter({ id: meta.id, publishedRevisionId: null })

    const result = await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        authorId: null,
        expectedClientRevisionToken: 'stale-token',
        resolveMusicEmbeds: NO_MUSIC,
      },
      'draft',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    expect(result.status).toBe('conflict')
    if (result.status === 'conflict') {
      expect(result.latest.id).toBe(latest.id.toString())
      expect(result.latest.revisionNo).toBe(5)
      expect(result.expectedToken).toBe('11111111-2222-3333-4444-555555555555')
    }
    expect(recordForceOverwrite).not.toHaveBeenCalled()
    expect(afterPublish).not.toHaveBeenCalled()
    const rows = await revisionsOf(meta.id)
    expect(rows).toHaveLength(1)
    expect(rows[0].clientRevisionToken).toBe('11111111-2222-3333-4444-555555555555')
    expect(rows[0].body).toEqual(emptyLexicalBody())
  })
})

describe('content/lifecycle — saveBody publish side effects', () => {
  it('runs afterPublish on a successful publish', async () => {
    const meta = await seedPost()
    const { adapter, afterPublish } = makeAdapter({ id: meta.id, publishedRevisionId: null })

    const result = await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        authorId: 5,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'publish',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    expect(result.status).toBe('saved')
    expect(afterPublish).toHaveBeenCalledTimes(1)
    const rows = await revisionsOf(meta.id)
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe('published')
    const metaRows = await db.select().from(postMetaTable).where(eq(postMetaTable.id, meta.id))
    expect(metaRows[0].published).toBe(true)
    expect(metaRows[0].publishedRevisionId).toBe(rows[0].id)
  })

  it('does not run afterPublish for a draft save', async () => {
    const meta = await seedPost()
    const { adapter, afterPublish } = makeAdapter({ id: meta.id, publishedRevisionId: null })

    await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        authorId: null,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'draft',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    expect(afterPublish).not.toHaveBeenCalled()
    const rows = await revisionsOf(meta.id)
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe('draft')
    const metaRows = await db.select().from(postMetaTable).where(eq(postMetaTable.id, meta.id))
    expect(metaRows[0].publishedRevisionId).toBeNull()
  })
})

describe('content/lifecycle — body projections', () => {
  it('fills all three projection columns on a draft save', async () => {
    const meta = await seedPost()
    const { adapter } = makeAdapter({ id: meta.id, publishedRevisionId: null })

    const result = await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        authorId: null,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'draft',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    expect(result.status).toBe('saved')
    expect(computeProjectionsSpy).toHaveBeenCalledTimes(1)
    const rows = await revisionsOf(meta.id)
    expect(rows[0].bodyHtml).toBe('<p>Hello world</p>')
    expect(rows[0].bodyText).toBe('Hello world')
    expect(rows[0].bodyHtmlFeed).toBe('<p>Hello world</p>')
  })

  it('fills the projection columns on publish', async () => {
    const meta = await seedPost()
    const { adapter } = makeAdapter({ id: meta.id, publishedRevisionId: null })

    const result = await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        authorId: null,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'publish',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    expect(result.status).toBe('saved')
    const rows = await revisionsOf(meta.id)
    expect(rows[0].status).toBe('published')
    expect(rows[0].bodyHtml).toBe('<p>Hello world</p>')
    expect(rows[0].bodyHtmlFeed).toBe('<p>Hello world</p>')
  })

  it('derives heading ids and the TOC slugs from the same content-slug derivation', async () => {
    const meta = await seedPost()
    const { adapter } = makeAdapter({ id: meta.id, publishedRevisionId: null })

    await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: lexicalBodyWith([
          lexicalHeading('h2', '你好 世界'),
          lexicalHeading('h3', 'Hello World'),
          lexicalHeading('h2', '你好 世界'),
        ]),
        authorId: null,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'publish',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    const rows = await revisionsOf(meta.id)
    expect(rows[0].bodyHtml).toContain('<h2 id="ni-hao-shi-jie">你好 世界</h2>')
    expect(rows[0].bodyHtml).toContain('<h3 id="hello-world">Hello World</h3>')
    expect(rows[0].bodyHtml).toContain('<h2 id="ni-hao-shi-jie-1">你好 世界</h2>')
    expect(rows[0].headings).toEqual([
      { depth: 2, text: '你好 世界', slug: 'ni-hao-shi-jie' },
      { depth: 3, text: 'Hello World', slug: 'hello-world' },
      { depth: 2, text: '你好 世界', slug: 'ni-hao-shi-jie-1' },
    ])
  })

  it('writes the feed-degraded variant for math and code blocks', async () => {
    const meta = await seedPost()
    const { adapter } = makeAdapter({ id: meta.id, publishedRevisionId: null })
    const body = lexicalBodyWith([
      { type: 'math', version: 1, tex: 'E=mc^2', mathml: '', svg: '' },
      { type: 'codeblock', version: 1, code: 'const a = 1', language: 'typescript', caption: '', highlightedHtml: '' },
    ])

    const result = await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body,
        authorId: null,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'draft',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    expect(result.status).toBe('saved')
    const rows = await revisionsOf(meta.id)
    expect(rows[0].bodyHtml).toContain('<math')
    expect(rows[0].bodyHtml).toContain('shiki')
    expect(rows[0].bodyHtmlFeed).toContain('<pre><code>E=mc^2</code></pre>')
    expect(rows[0].bodyHtmlFeed).toContain('<pre><code class="language-typescript">const a = 1</code></pre>')
    expect(rows[0].bodyHtmlFeed).not.toContain('<math')
    expect(rows[0].bodyHtmlFeed).not.toContain('shiki')
    expect(rows[0].bodyText).toContain('E=mc^2')
  })

  it('recomputes the projections when a draft is overwritten', async () => {
    const meta = await seedPost()
    const { adapter } = makeAdapter({ id: meta.id, publishedRevisionId: null })
    await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        authorId: null,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'draft',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: lexicalBodyWith([lexicalParagraph('Rewritten')]),
        authorId: null,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'draft',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    const rows = await revisionsOf(meta.id)
    expect(rows).toHaveLength(1)
    expect(rows[0].bodyHtml).toBe('<p>Rewritten</p>')
    expect(rows[0].bodyText).toBe('Rewritten')
  })

  it('skips the projection computation entirely on the no-op save path', async () => {
    const meta = await seedPost()
    const canonical = await canonicalizeLexicalEditorState(VALID_BODY)
    await seedRevision(meta.id, {
      status: 'published',
      body: testFixture<ContentRow['body']>(canonical),
      bodyHtml: '<p>Hello world</p>',
      bodyText: 'Hello world',
      bodyHtmlFeed: '<p>Hello world</p>',
    })
    const { adapter } = makeAdapter({ id: meta.id, publishedRevisionId: null })
    computeProjectionsSpy.mockClear()

    const result = await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        authorId: null,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'draft',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    expect(result.status).toBe('saved')
    expect(computeProjectionsSpy).not.toHaveBeenCalled()
    expect(await revisionsOf(meta.id)).toHaveLength(1)
  })

  it('degrades to NULL projection columns with a warning when the render fails', async () => {
    const meta = await seedPost()
    const { adapter } = makeAdapter({ id: meta.id, publishedRevisionId: null })
    computeProjectionsSpy.mockRejectedValueOnce(new Error('render boom'))

    const result = await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        authorId: null,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'draft',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    expect(result.status).toBe('saved')
    expect(result.warningDescriptors?.map((d) => d.messageKey)).toEqual(['content.warning.projectionFailed'])
    const rows = await revisionsOf(meta.id)
    expect(rows).toHaveLength(1)
    expect(rows[0].bodyHtml).toBeNull()
    expect(rows[0].bodyText).toBeNull()
    expect(rows[0].bodyHtmlFeed).toBeNull()
  })
})

describe('content/lifecycle — host card projections', () => {
  it('renders the three host cards into all projection columns on save', async () => {
    const meta = await seedPost()
    const { adapter } = makeAdapter({ id: meta.id, publishedRevisionId: null })
    const body = lexicalBodyWith([
      lexicalParagraph('before'),
      { type: 'solution', version: 1, content: '<p>答案 42</p>' },
      { type: 'two-column', version: 1, left: '<p>左栏</p>', right: '<p>右栏</p>' },
      lexicalMusicPlayer('p1'),
      lexicalParagraph('after'),
    ])
    const music = stubMusicResolver({
      p1: {
        id: 'p1',
        name: 'Song',
        artist: 'Artist',
        album: '',
        url: '/storage/music/song.mp3',
        pic: '/storage/music/cover.png',
        lyric: 'la-la',
      },
    })

    const result = await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body,
        authorId: null,
        resolveMusicEmbeds: music,
      },
      'draft',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    expect(result.status).toBe('saved')
    const rows = await revisionsOf(meta.id)
    expect(rows[0].bodyHtml).toContain('solution-begin')
    expect(rows[0].bodyHtml).toContain('<p>答案 42</p>')
    expect(rows[0].bodyHtml).toContain('data-pt-two-column=""')
    expect(rows[0].bodyHtml).toContain('data-side="right"')
    expect(rows[0].bodyHtml).toContain('class="aplayer"')
    expect(rows[0].bodyHtml).toContain('data-name="Song"')
    expect(rows[0].bodyHtml).toContain('data-url="/storage/music/song.mp3"')
    expect(rows[0].bodyHtmlFeed).toContain('<p>答案 42</p>')
    expect(rows[0].bodyHtmlFeed).not.toContain('solution-begin')
    expect(rows[0].bodyHtmlFeed).toContain('<p>左栏</p><p>右栏</p>')
    expect(rows[0].bodyHtmlFeed).toContain('<figcaption>🎵 Song — Artist</figcaption>')
    expect(rows[0].bodyText).toContain('答案 42')
    expect(rows[0].bodyText).toContain('左栏\n右栏')
    expect(rows[0].bodyText).toContain('Song\nArtist')
  })
})

describe('content/lifecycle — KobatoImage closed loop', () => {
  it('persists the four host keys, host cards, and block format through save → DB reread', async () => {
    const meta = await seedPost()
    const { adapter } = makeAdapter({ id: meta.id, publishedRevisionId: null })
    const body = lexicalBodyWith([
      lexicalParagraph('before'),
      { ...lexicalParagraph('Centered line'), format: 'center' },
      lexicalImage({
        src: '/storage/posts/cover.png',
        thumbhash: 'THUMB',
        storagePath: 'posts/cover.png',
        imageId: '42',
        layout: 'right',
      }),
      { type: 'solution', version: 1, content: '<p>答案</p>' },
      { type: 'two-column', version: 1, left: '<p>左</p>', right: '<p>右</p>' },
      lexicalMusicPlayer('p1'),
    ])
    const music = stubMusicResolver({
      p1: { id: 'p1', name: 'Song', artist: 'Artist', album: '', url: '/storage/music/song.mp3', pic: '', lyric: '' },
    })

    const result = await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body,
        authorId: null,
        resolveMusicEmbeds: music,
      },
      'draft',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    expect(result.status).toBe('saved')
    const rows = await revisionsOf(meta.id)
    expect(rows).toHaveLength(1)

    const savedBody = testFixture<{ root: { children: Record<string, unknown>[] } }>(rows[0].body)
    const children = savedBody.root.children
    const image = children.find((node) => node.type === 'image')
    expect(image).toMatchObject({
      src: '/storage/posts/cover.png',
      thumbhash: 'THUMB',
      storagePath: 'posts/cover.png',
      imageId: '42',
      layout: 'right',
    })
    expect(children.find((node) => node.type === 'solution')).toMatchObject({ content: '<p>答案</p>' })
    expect(children.find((node) => node.type === 'two-column')).toMatchObject({ left: '<p>左</p>', right: '<p>右</p>' })
    expect(children.find((node) => node.type === 'music-player')).toMatchObject({ playerId: 'p1', name: 'Song' })
    const centered = children.find((node) => node.type === 'paragraph' && node.format === 'center')
    expect(centered).toBeDefined()

    expect(rows[0].imageSources).toEqual(['posts/cover.png'])
    expect(rows[0].bodyHtml).toContain('data-thumbhash="THUMB"')
    expect(rows[0].bodyHtml).toContain('data-layout="right"')
    expect(rows[0].bodyHtml).toContain('solution-begin')
    expect(rows[0].bodyText).toContain('cover')
    expect(rows[0].bodyHtmlFeed).not.toBeNull()
  })
})

describe('content/lifecycle — compact storage dialect', () => {
  it('persists the body in the compact dialect and heals it through the schema', async () => {
    const meta = await seedPost()
    const { adapter } = makeAdapter({ id: meta.id, publishedRevisionId: null })

    const result = await saveBody(
      db,
      adapter,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        authorId: null,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'draft',
      ADMIN_ACTOR,
      BODY_EFFECTS,
    )

    expect(result.status).toBe('saved')
    const rows = await revisionsOf(meta.id)
    expect(rows).toHaveLength(1)

    const stored = testFixture<{ root: Record<string, unknown> }>(rows[0].body)
    expect(stored.root).not.toHaveProperty('version')
    expect(stored.root).not.toHaveProperty('format')
    const paragraph = testFixture<Record<string, unknown>[]>(stored.root.children)[0]
    expect(paragraph).not.toHaveProperty('version')
    expect(paragraph).not.toHaveProperty('indent')
    expect(testFixture<Record<string, unknown>[]>(paragraph.children)[0]).not.toHaveProperty('detail')

    expect(lexicalEditorStateSchema.parse(rows[0].body)).toEqual(lexicalEditorStateSchema.parse(VALID_BODY))
  })
})

describe('content/lifecycle — loadDraftPreviewBySlug', () => {
  it('returns null when the slug does not resolve to a meta row', async () => {
    const { adapter } = makeAdapter(null)
    expect(await loadDraftPreviewBySlug(db, adapter, 'nope', ADMIN_ACTOR)).toBeNull()
  })

  it('projects the adapter preview with the draft flag', async () => {
    const meta = await seedPost()
    await seedRevision(meta.id, { status: 'draft' })
    const { adapter } = makeAdapter({ id: meta.id, publishedRevisionId: null })

    const result = await loadDraftPreviewBySlug(db, adapter, 'hello', ADMIN_ACTOR)

    expect(result).not.toBeNull()
    expect(result?.preview.id).toBe(meta.id.toString())
    expect(result!.hasNewerDraft).toBe(true)
  })
})

afterAll(() => {
  vi.restoreAllMocks()
})
