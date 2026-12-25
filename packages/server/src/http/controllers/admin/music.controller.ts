import { idFromString } from '@kobato/api/floor/utils/id'
import { adminMusicContract } from '@kobato/api/rpc/admin/music'
import { actorOf } from '@kobato/server/domains/identity/types'
import { addMusic, deleteMusic, updateMusicMetadata } from '@kobato/server/domains/music/mutate'
import { findMusicDtoById, listMusicForAdmin, searchMusic } from '@kobato/server/domains/music/query'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

const impl = implementForAccess(adminMusicContract, 'author')

const list = impl.list.handler(({ input, context }) =>
  listMusicForAdmin(
    context.db,
    {
      q: input.q,
      offset: input.offset,
      limit: input.limit,
      sortBy: input.sortBy,
      sortOrder: input.sortOrder,
    },
    context.settings,
  ),
)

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
    actorOf(context.viewer),
    context.settings,
  )
  return { music }
})

const get = impl.get.handler(async ({ input, context }) => {
  const music = await findMusicDtoById(context.db, idFromString(input.id), context.settings)
  if (music === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('music.error.notFoundOrDeleted'))
  }
  return { music }
})

const remove = impl.delete.handler(async ({ input, context }) => {
  await deleteMusic(context.db, idFromString(input.id), actorOf(context.viewer), context.runtime)
})

export interface AdminMusicPorts {
  searchMusic?: typeof searchMusic
  addMusic?: typeof addMusic
}

export function createAdminMusicRouter(ports: AdminMusicPorts = {}) {
  const search = impl.search.handler(({ input }) =>
    (ports.searchMusic ?? searchMusic)(input.source ?? 'netease', input.keyword, input.limit, input.offset),
  )
  const add = impl.add.handler(async ({ input, context }) => {
    const music = await (ports.addMusic ?? addMusic)(
      context.db,
      {
        source: input.source,
        sourceId: input.sourceId,
        uploader: {
          id: idFromString(context.viewer.id),
          name: context.viewer.name,
        },
      },
      context.settings,
      context.runtime,
    )
    return { music }
  })
  return impl.router({
    list,
    search,
    add,
    get,
    update,
    delete: remove,
  })
}

export const adminMusicRouter = createAdminMusicRouter()
