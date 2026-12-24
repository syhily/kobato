import type { AdminTagUpsertInput } from '@kobato/api/contracts/admin/tags'

import { adminTagsContract } from '@kobato/api/rpc/admin/tags'

import { deleteAdminTag, listTagsForAdmin, upsertAdminTag } from '../../../domains/taxonomies/tags/service'
import { implementAdmin, implementAuthor } from '../../orpc-base'
import { contentWrite } from '../../rpc-cache'
import { makeSimpleEntityVerbs } from './entity-shared'

const authorImpl = implementAuthor(adminTagsContract)
const adminImpl = implementAdmin(adminTagsContract)

const list = authorImpl.list.handler(({ input, context }) =>
  listTagsForAdmin(context.db, { q: input.q, offset: input.offset, limit: input.limit }),
)

const verbs = makeSimpleEntityVerbs({
  entity: 'tag',
  key: 'tag',
  notFoundMessage: 'taxonomy.error.notFound',
  notFoundParams: { entity: 'tag' },
  passViewer: true,
  domainInput: (id, input: AdminTagUpsertInput) => ({
    id,
    name: input.name,
    slug: input.slug,
    ogImage: input.ogImage,
  }),
  upsert: upsertAdminTag,
  remove: deleteAdminTag,
})

const upsert = authorImpl.upsert.use(contentWrite).handler(verbs.upsert)

const deleteForAuthor = authorImpl.delete.handler(verbs.delete)
const deleteForAdmin = adminImpl.delete.use(contentWrite).handler(verbs.delete)

export const adminTagsRouter = {
  ...authorImpl.router({ list, upsert, delete: deleteForAuthor }),
  delete: deleteForAdmin,
}
