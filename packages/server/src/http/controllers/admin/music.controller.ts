import { idFromString } from '@kobato/api/floor/utils/id'
import { adminMusicContract } from '@kobato/api/rpc/admin/music'
import { toActor } from '@kobato/server/domains/identity/service'
import { addMusic, deleteMusic, updateMusicMetadata } from '@kobato/server/domains/music/mutate'
import { findMusicDtoById, listMusicForAdmin, searchMusic } from '@kobato/server/domains/music/query'
import { implementForAccess, localizedOrpcError } from '@kobato/server/http/orpc-base'

const impl = implementForAccess(adminMusicContract, 'author')

const list = impl.list.handler(({ input, context }) =>
  listMusicForAdmin(context.db, {
    q: input.q,
    offset: input.offset,
    limit: input.limit,
    sortBy: input.sortBy,
    sortOrder: input.sortOrder,
  }),
)

const search = impl.search.handler(({ input }) =>
  searchMusic(input.source ?? 'netease', input.keyword, input.limit, input.offset),
)

const add = impl.add.handler(async ({ input, context }) => {
  const music = await addMusic(context.db, {
    source: input.source,
    sourceId: input.sourceId,
    uploader: {
      id: idFromString(context.viewer.id),
      name: context.viewer.name,
    },
  })
  return { music }
})

const update = impl.update.handler(async ({ input, context }) => {
  const music = await updateMusicMetadata(
    context.db,
    {
      id: idFromString(input.id),
      name: input.name,
      artist: input.artist,
      album: input.album,
      lyric: input.lyric ?? null,
    },
    toActor(context.viewer),
  )
  return { music }
})

const get = impl.get.handler(async ({ input, context }) => {
  const music = await findMusicDtoById(context.db, idFromString(input.id))
  if (music === null) {
    throw localizedOrpcError(context, 'NOT_FOUND', 'music.error.notFoundOrDeleted')
  }
  return { music }
})

const remove = impl.delete.handler(async ({ input, context }) => {
  await deleteMusic(context.db, idFromString(input.id), toActor(context.viewer))
})

export const adminMusicRouter = impl.router({
  list,
  search,
  add,
  get,
  update,
  delete: remove,
})
