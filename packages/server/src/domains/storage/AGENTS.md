# Storage domain conventions

S3 is configured on the assets settings section; first-time saves of `assets.storage.*` are connectivity-probed
(`validateS3Config`) before persisting.

- Write-path URL rules live OUTSIDE `assetsSchema` (hydration keeps reading legacy `http://` rows): the section's
  `writeSchema` requires `https://` and restricts `urlTemplate` to an https full URL carrying `{src}` or a scheme-less
  relative suffix.
- Once `storage.enabled` is true the config is LOCKED: `updateBlogSettingsSection` rejects `storage.*` patches unless
  `{ allowStorageConfigOverride: true }` (reserved for the migration task). ONE exemption: a patch changing only the
  keys or `urlTemplate` is allowed while locked and still probed. Everything else requires a migration.
- Every backend switch runs through the migration task in `s3-migration.ts`: copy ALL objects (listing-driven,
  cursor-checkpointed) → flip config + driver columns → catch-up passes; cancellable and resumable, with a consistency
  verification on completion. Migration targets use `createS3BackendFromConfig`, never the settings-driven singleton. It
  is a Platform domain importing no Core/Feature domain: collaborators are injected through `wireS3Migration` at the
  composition root.
- Key policy lives in ONE module, `packages/server/src/infra/storage/key-policy.ts` (extension → Content-Type,
  key-prefix → cache visibility, visibility → Cache-Control); the serving routes, the S3 adapter's write-time headers,
  and the migration all read from it.

## Asset URLs

- Asset URLs are site-owned: content stores origin-relative `/storage/<key>` references and `resolveAssetUrl`
  (`infra/storage/public-url.ts`) emits `${siteIdentity.website}/storage/<key>` for BOTH drivers — never the CDN base.
  The path grammar is the contract floor's (`@kobato/api/floor/assets/asset-url.ts`).
- With S3 primary, the `storage.object` and `fonts.embedded` procedures answer the `redirect` envelope to the public
  base URL via `s3StorageRedirect` (an unconfigured public base is the `'unavailable'` signal, translated into
  `SERVICE_UNAVAILABLE`); the CDN transform template is applied AT THAT BOUNDARY — clients signal transform intent with
  `w`/`h`/`q` params on the site-owned URL and the redirect substitutes them. Local-driver reads go through
  `domains/storage/local-object.ts` and the shared answer builder `http/media-resource.ts`.
- Both drivers read the transform intent through the one parser, `domains/storage/transform-request.ts` (a `w`/`h` pair
  within 4096 px; `q` optional). On the local driver the pair is answered by sharp instead of a redirect:
  `domains/storage/image-variant.ts` resizes to cover without enlarging, negotiates the container from the forwarded
  `Accept` by quality weight (avif, then webp, then the source container; the request's `q` defaults to 80), runs in the
  image worker pool as `storage.variant`, and caches the bytes in the fixed `imageVariant` cache bucket keyed on the
  source key and etag plus the size, quality, and container (30-day TTL; the hourly sweep evicts the oldest entries past
  the byte cap declared in `infra/cache/kv-maintenance.ts`). Only single-frame jpeg/png/webp/avif keys transform — gif,
  svg, animated sources, and an incomplete pair answer the original bytes with their immutable profile, while a
  transform that FAILS answers the original bytes under a five-minute freshness, still `Vary: Accept`, so a transient
  worker outage is never baked into a cache. The front-ends emit the params for site-owned srcs whenever the template is
  set or the local driver is primary (`localTransforms` in `@kobato/api/floor/assets/images`).
- Boundaries that must be absolute (feeds, OG meta) absolutize srcs while computing `bodyHtmlFeed`.
  `asset-url-backfill.ts` rewrites legacy references once at boot and after each completed storage migration.
