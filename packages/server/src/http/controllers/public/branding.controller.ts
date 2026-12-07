import { PUBLIC_REVALIDATED_CACHE_CONTROL } from '@kobato/api/floor/utils/cache-control'
import { brandingContract } from '@kobato/api/rpc/public/branding'
import { ASSET_ROUTES, resolveSiteAsset } from '@kobato/server/domains/assets/services/routes'
import { contentNotFound } from '@kobato/server/http/content-not-found'
import { implementPublic } from '@kobato/server/http/orpc-base'
import { resourceAnswer } from '@kobato/server/http/pipelines/resource-read'

const impl = implementPublic(brandingContract)

const asset = impl.asset.handler(async ({ input }) => {
  if (!(input.path in ASSET_ROUTES)) {
    contentNotFound()
  }
  const resolved = await resolveSiteAsset(input.path, { original: input.original === true })
  if (!resolved) {
    contentNotFound()
  }
  const etag = `"${resolved.etag}"`
  return resourceAnswer(
    {
      ifNoneMatch: input.ifNoneMatch,
      etag,
      body: () => new Blob([new Uint8Array(resolved.content)], { type: resolved.contentType }),
    },
    { contentType: resolved.contentType, cacheControl: PUBLIC_REVALIDATED_CACHE_CONTROL, contentLanguage: null },
  )
})

export const brandingRouter = impl.router({
  asset,
})
