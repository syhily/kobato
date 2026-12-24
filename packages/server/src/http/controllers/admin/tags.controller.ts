import { idFromString } from '@kobato/api/floor/utils/id'
import { adminTagsContract } from '@kobato/api/rpc/admin/tags'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/record'
import { deleteAdminTag, listTagsForAdmin, upsertAdminTag } from '@kobato/server/domains/taxonomies/tags/service'
import { simpleEntityAuditActions } from '@kobato/server/http/controllers/admin/entity-shared'
import { implementAdmin, implementAuthor } from '@kobato/server/http/orpc-base'
import { contentWrite } from '@kobato/server/http/rpc-cache'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

const impl = implementAuthor(adminTagsContract)
const adminImpl = implementAdmin(adminTagsContract)
const auditActions = simpleEntityAuditActions('tag')

const list = impl.list.handler(({ input, context }) =>
  listTagsForAdmin(context.db, { q: input.q, offset: input.offset, limit: input.limit }),
)

const upsert = impl.upsert.use(contentWrite).handler(async ({ input, context }) => {
  const id = input.id !== undefined ? idFromString(input.id) : undefined
  const tag = await upsertAdminTag(
    context.db,
    {
      id,
      name: input.name,
      slug: input.slug,
      ogImage: input.ogImage,
    },
    context.viewer,
  )
  recordAuditEventFromContext(context, {
    action: id === undefined ? auditActions.created : auditActions.updated,
    resourceType: 'tag',
    resourceId: tag.id,
  })
  return { tag }
})

const remove = adminImpl.delete.use(contentWrite).handler(async ({ input, context }) => {
  if (!(await deleteAdminTag(context.db, idFromString(input.id), context.viewer))) {
    throw new DomainError('NOT_FOUND', descriptorFor('taxonomy.error.notFound', { entity: 'tag' }))
  }
  recordAuditEventFromContext(context, {
    action: auditActions.deleted,
    resourceType: 'tag',
    resourceId: input.id,
  })
})

export const adminTagsRouter = impl.router({ list, upsert, delete: remove })
