# Fonts

Self-hosted web-font slicing. `slice.ts` drives the `@kobato/fonts` Node-API native addon — a vendored fork of
[KonghaYao/cn-font-split](https://github.com/KonghaYao/cn-font-split) living at `packages/fonts/` with its own
AGENTS.md. The binding runs on the libuv pool, so the event loop is never blocked. `vendor/napi-split.ts` is the binding
seam, loading the addon through `nativeRequire(FONTS_ADDON_SPEC)`: dev resolves the workspace package's `./fonts.node`
export; a release ships the package trimmed to `package.json` + `fonts.node` under the release's `node_modules/`.

- A rejection by the addon is rethrown by the seam as `FontSplitRejectedError`; `sliceFont` turns it into
  `DomainError('BAD_REQUEST', 'fonts.error.unreadable')` and logs the native reason. A font that passes the
  pre-validation but cannot be read is the uploader's problem; an unavailable addon or a missing `result.css` stays an
  internal error. The addon resolves to `{ files, warnings }`; the seam logs every warning at warn level instead of
  dropping it. `sliceFont` asks for a reproducible stylesheet (no generation timestamp), so re-slicing the same font
  yields byte-identical CSS and a stable ETag.
- Packages live at `fonts/<sha256>/<algorithmVersion>/`; the version comes from the addon's algorithm fingerprint
  (schema version, tables, frequencies, DP λ/μ, WOFF2 quality, probe settings), so an algorithm change derives new keys
  and never mixes with stale slices. The row's `cssKey` embeds the version — no schema column. Font source bytes are not
  stored.
- Re-uploading the same bytes under a new algorithm version re-slices, repoints the row, and removes the stale package
  best-effort. The family name is part of the package (the CSS `font-family` and its `local()` source): the same bytes
  under another family name re-slice into the same prefix and rename the row in place, so id and slot references stay
  valid; under the same version and family name the upload is a no-op. Concurrent uploads of identical bytes coalesce
  process-locally on the sha256.
- The addon is compiled, not vendored as a binary: `pnpm --filter @kobato/fonts run build` must run once per machine
  before `pnpm dev` or any test touching `sliceFont`, and in CI before `dist:build` — the seam throws an actionable
  error when it is missing. Updating: take upstream fixes into `packages/fonts/` by hand following its AGENTS.md;
  `cargo test` plus the real-TTF `sliceFont` unit test are the drift guards.
