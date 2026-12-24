# Design: resumable uploads on oRPC (tus)

Status: pinned design, ready for implementation. Revised on 2026-12-08 after two review rounds; §2 lists every decision
and each behavioural one is carried through §4–§8 and pinned by a test in §11. Date: 2026-12-08.

- Evidence and the alternatives that were rejected: [the research note](../research/tus-resumable-upload.md). Where its
  §8 differs from this document, this document wins.
- Scope: every file upload from the admin UI and the setup wizard to the kobato server.
- Verified with tus-js-client 4.3.1 (Node build) on 2026-12-08: `uploadUrl` and `chunkSize` set after construction;
  reload-style resume from a known URL **when the caller supplies the same `File` again**; an already-complete upload
  succeeding on `HEAD` alone; `HEAD` `401` and `404` ending the upload without retries or re-creation, and `start()`
  resuming after sign-in. The spike used URL storage; the final wrapper owns its resume record because tus deletes its
  stored URL on a HEAD `401`, which would otherwise break full-page sign-in followed by reselection. The server side of
  the plugin shape is research §7. A browser reload by itself does not preserve a `File`.

## 1. Goals

1. **Resumable.** An interrupted byte transfer continues from the last byte the server has, across network failures,
   pause and server restart. After a page reload or a full-page sign-in, the user reselects the same file on the same
   upload surface and resumes; no automatic file restoration is claimed. If the page and its `File` are still alive,
   sign-in expiry resumes without reselection. A completion that fails for an infrastructure reason, including a busy
   restore machine, is retried without uploading the bytes again; only a definitive domain rejection or a confirmed
   consumption starts over.
2. **Visible.** Every upload uses the same headless state model. Admin forms, dialogs and restore use the shared
   `UploadStatus`/`UploadProgress` family; editor cards use Inkling's single `UploadChrome` renderer fed by that model.
   No call site owns a separate progress state machine. Progress updates are coalesced, a stalled request is detected
   and resumed without user action, and only the phase label and errors are announced to assistive technology.
3. **Streaming.** PATCH transfer memory is independent of file size. Completion never repeats the old multipart parser
   buffering; backup and canvas-font processing do not allocate a source-sized buffer, and the
   image/font/MaxMind/branding consumers have explicit per-kind memory limits and tests (§6.4, §11).
4. **Bounded.** Upload size is controlled per kind, per request, per upload and by an atomic global staging quota. The
   quota and the owner cap reclaim an idle upload before they reject, so nobody can lock anybody out of uploading.

Out of scope: parallel uploads (tus `concatenation`), checksums, deferred length, `X-HTTP-Method-Override`, standard tus
creation (`POST` to the tus base path), S3 multipart mapping, uploads from the public site, persisting file bytes for
automatic reload resume, and implementing resumable downloads. The download pattern and existing reuse points are pinned
in §13 so this change does not close that path.

## 2. Decisions

| #   | Decision                                                                                                                                                                                                                                                                                                                                 | Why                                                                                                                                                                                          |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | tus transfers run **inside oRPC**: a handler plugin rewrites tus verbs into procedures                                                                                                                                                                                                                                                   | Keeps CSRF, session, role and rate-limit in one pipeline; verified by the spike (research §7)                                                                                                |
| D2  | An upload is created by a **typed oRPC procedure**, not by tus `POST`; the client starts                                                                                                                                                                                                                                                 | Typed metadata and errors, and the server can return the chunk size. tus-js-client supports a known `uploadUrl` (spike T6). Known cost: every fresh upload begins with a HEAD (§10)          |
|     | tus-js-client with `uploadUrl`                                                                                                                                                                                                                                                                                                           |                                                                                                                                                                                              |
| D3  | The plugin handles `HEAD`, `PATCH`, `DELETE` and `OPTIONS` only                                                                                                                                                                                                                                                                          | Follows from D2                                                                                                                                                                              |
| D4  | Bytes are staged on the **local data disk**; processing stays in the existing procedures                                                                                                                                                                                                                                                 | Every consumer already needs a local buffer or stream; the S3 backend stays `PutObjectCommand`-only                                                                                          |
| D5  | Completion procedures take `{ uploadId }`; the `{ file }` inputs are **removed** in the                                                                                                                                                                                                                                                  | The owner asked to replace the current implementation; the repo already retires contract shapes outright. A split front and its backend are therefore released together (§10)                |
|     | same change (hard cut)                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                              |
| D6  | Per-kind size limits are **unchanged**: contract constants, plus `settings.upload.maxBytes` for                                                                                                                                                                                                                                          | Owner's decision; the separate global staging quota is a resource limit, not a per-kind file limit                                                                                           |
|     | images                                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                              |
| D7  | Retry uses the **tus-js-client defaults** (`retryDelays [0, 1000, 3000, 5000]`, default                                                                                                                                                                                                                                                  | Owner's decision; the wrapper observes the zero-based retry argument without changing retry eligibility                                                                                      |
|     | retry predicate)                                                                                                                                                                                                                                                                                                                         |                                                                                                                                                                                              |
| D8  | Chunk size = `min(limits.maxRequestBodySize, 32 MiB)`, returned by the server                                                                                                                                                                                                                                                            | A chunk must never exceed the existing request-body enforcement, including configured limits below 1 MiB                                                                                     |
| D9  | `append`, `status`, `terminate`, claim and expiry deletion serialize on one **in-process mutex per                                                                                                                                                                                                                                       | A HEAD must never report a half-written offset; expiry rechecks under the same mutex; avoids non-standard `423`; a stuck holder cannot hang a HEAD for longer than the append timeout        |
|     | upload**; a waiter gives up after **30 seconds** with `503` and leaves the queue when its own request aborts                                                                                                                                                                                                                             |                                                                                                                                                                                              |
| D10 | Incomplete uploads expire **72 hours** after their last byte and complete-unclaimed ones **7 days** after completion; swept hourly; at most **8** unclaimed                                                                                                                                                                              | Bounds each owner without a dead end: an abandoned upload cannot lock its owner out for days. A separate atomic global quota bounds the whole directory, including concurrent creates        |
|     | uploads per `(scope, owner)`; at the cap the owner's most-idle upload, idle for at least **1 hour**, is evicted before rejecting                                                                                                                                                                                                         |                                                                                                                                                                                              |
| D11 | `append` has a **10 minute** total timeout and a **60 second** idle timeout                                                                                                                                                                                                                                                              | Node's `requestTimeout` is disabled (`HTTP_SERVER_OPTIONS`), so the procedure owns it                                                                                                        |
| D12 | Reload resume means **reselect-and-resume** (full intent fingerprint + SDK-owned `localStorage`), not                                                                                                                                                                                                                                    | Browser storage cannot restore a `File`; full intent prevents stale metadata; owning the record prevents tus HEAD 401                                                                        |
|     | automatic file restoration; the record survives 401 and is removed on completion/cancel/terminal loss                                                                                                                                                                                                                                    | from evicting it before a full-page sign-in. tus built-in URL storage is disabled                                                                                                            |
| D13 | `tus-node-server` is **not** a dependency                                                                                                                                                                                                                                                                                                | Its engine only pays off in a short-circuiting plugin or a Hono mount; none of its stores is needed (research §5)                                                                            |
| D14 | New dependency: `tus-js-client@^4.3.1`, a runtime dependency of `packages/sdk` only (a `packages/server` devDependency exists solely for the end-to-end test)                                                                                                                                                                            | MIT; browser build is XHR-based; imported dynamically so SSR never loads it                                                                                                                  |
| D15 | A claim returns the **typed create payload**, and create and claim both enforce kind-specific role                                                                                                                                                                                                                                       | Completion only receives `{ uploadId }`; authorization and fields such as image metadata must survive that move                                                                              |
| D16 | Creation atomically reserves **4 GiB globally and at most 1024 uploads**, in addition to the owner cap; when a limit is reached, the most-idle upload of any owner, idle for at least **1 hour**, is evicted before answering `stagingFull`                                                                                              | A per-owner count alone does not bound disk usage across admins or setup sessions; reservation closes create races; eviction keeps one owner's abandoned backups from starving everyone else |
| D17 | A failed completion **keeps the complete upload** when the cause is an infrastructure error, a timeout, a client abort or a busy restore machine; it is consumed only by success or a definitive domain rejection                                                                                                                        | Re-uploading a 500 MiB backup because a restore was already running, or because of a 5xx, is the waste tus exists to remove. Bytes that a domain rule rejected are never worth a retry       |
| D18 | The SDK has a **stall watchdog**: a PATCH with no progress for 90 seconds, or a HEAD or probe longer than 30 seconds, is aborted and resumed; a DELETE is bounded by the same timeout but never restarted (there is nothing to resume and the sweep is the backstop); three restarts without an acknowledged byte end the run as `error` | tus-js-client's XHR stack has no timeout, and the server's idle timeout cannot reach a connection that black-holed. Progress that can freeze forever is not visible progress                 |

## 3. Overview

```
admin UI / setup wizard (apps/kobato)        kobato server, one RPCHandler
┌──────────────────────────────────┐
│ UploadStatus / UploadChrome      │
│ useFileUpload / controller       │
│   1. POST /rpc/admin/uploads/create        { kind, file facts, metadata }
│              ───────────────────────────▶  admin.uploads.create  ─▶ staged file + sidecar
│      ◀─ { id, uploadUrl, chunkSize, expiresAt }
│   2. HEAD  /rpc/tus/admin/{id}   ───────▶  plugin ─▶ admin.uploads.status  ─▶ 200 Upload-Offset
│      PATCH /rpc/tus/admin/{id}   ───────▶  plugin ─▶ admin.uploads.append  ─▶ 204 Upload-Offset
│      …                                                         (streamed to the staged file)
│   3. POST /rpc/admin/fonts/upload { uploadId } ─▶ existing procedure ─▶ { font }
└──────────────────────────────────┘
```

Components:

| Layer             | Module                                                                                                 | Responsibility                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `packages/api`    | `contracts/primitives.ts`                                                                              | tus wire constants, base paths, chunk and staging-quota rules                                          |
|                   | `contracts/admin/uploads.ts`, `rpc/admin/uploads.ts`                                                   | typed create payloads and `admin.uploads.*` contract                                                   |
|                   | `contracts/account/setup.ts`, `rpc/account/setup.ts`                                                   | `account.setup.uploads.*` contract                                                                     |
| `packages/server` | `infra/uploads/staged-uploads.ts`                                                                      | staging store, atomic quota reservation with idle eviction, bounded turn wait, typed claim, expiry job |
|                   | `http/plugins/tus-upload-handler-plugin.ts`                                                            | tus wire → procedures                                                                                  |
|                   | `http/staged-upload-claim.ts`                                                                          | http-layer claim: handler context, repeated role check, store outcome → localized oRPC error           |
|                   | `http/middlewares/tus-response.ts`                                                                     | protocol headers on every response, including pre-oRPC rejections                                      |
|                   | `http/controllers/admin/uploads.controller.ts`, `http/controllers/account/setup-uploads.controller.ts` | procedures and repeated authorization at claim                                                         |
| `packages/sdk`    | `browser/resumable-upload.ts`, `browser/resumable-upload-store.ts`, `browser/use-resumable-upload.ts`  | controller, durable resume records, full-intent identity and state                                     |
| `apps/kobato`     | `ui/design/components/upload-progress.tsx`, `upload-status.tsx`                                        | the shared admin/setup upload UI                                                                       |
|                   | `ui/design/lib/use-file-upload.ts` and the eight surfaces                                              | wiring; editor cards render through Inkling `UploadChrome`                                             |

## 4. Wire protocol

### 4.1 Paths

Two tus base paths, one per router scope:

| Scope           | tus base path            | Procedures                                             | Who may create                        |
| --------------- | ------------------------ | ------------------------------------------------------ | ------------------------------------- |
| `admin`         | `/rpc/tus/admin`         | `/rpc/admin/uploads/{append,status,terminate}`         | signed-in users, role depends on kind |
| `account-setup` | `/rpc/tus/account/setup` | `/rpc/account/setup/uploads/{append,status,terminate}` | a session with a verified setup token |

An upload URL is `{base}/{id}` with `id = randomUUID()`. `uploadUrl` is returned as an absolute path; tus-js-client uses
a known `uploadUrl` as given and the browser resolves it against the page origin, which also keeps it correct behind a
front that forwards `/rpc`.

### 4.2 Requests the plugin handles

The plugin acts only at `{base}` (`OPTIONS` only) or at `{base}/{id}` with `id` matching `/^[A-Za-z0-9-]{36}$/`; every
other path, including `OPTIONS` below `{base}` and every request the plugin does not rewrite, calls `next()` untouched.

| Request                 | Checks, in order                                                                                                | Rewritten to                                                                                                     | Success response                                                                                                                                    |
| ----------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPTIONS {base}[/{id}]` | none                                                                                                            | answered by the plugin                                                                                           | `204`, `Tus-Version: 1.0.0`, `Tus-Extension: termination,expiration`, `Tus-Max-Size: 524288000`, no body                                            |
| `HEAD {base}/{id}`      | `Tus-Resumable: 1.0.0`                                                                                          | `POST {scope}/uploads/status`, body `{ json: { id } }`                                                           | `200`, `Upload-Offset`, `Upload-Length`, `Upload-Expires`, `X-Kobato-Upload-Chunk-Size`, `Cache-Control: no-store`, `Tus-Resumable: 1.0.0`, no body |
| `PATCH {base}/{id}`     | `Tus-Resumable: 1.0.0`; `Content-Type: application/offset+octet-stream`; `Upload-Offset` a non-negative integer | `POST {scope}/uploads/append`, body `{ json: { id, offset } }`; the request body stream is passed on the context | `204`, `Upload-Offset`, `Upload-Expires`, `Tus-Resumable: 1.0.0`, no body                                                                           |
| `DELETE {base}/{id}`    | `Tus-Resumable: 1.0.0`                                                                                          | `POST {scope}/uploads/terminate`, body `{ json: { id } }`                                                        | `204`, `Tus-Resumable: 1.0.0`, no body                                                                                                              |

Check failures are answered by the plugin without a procedure:

| Condition                                       | Response                                            |
| ----------------------------------------------- | --------------------------------------------------- |
| `Tus-Resumable` missing or not `1.0.0`          | `412`, `Tus-Version: 1.0.0`, `Tus-Resumable: 1.0.0` |
| PATCH without `application/offset+octet-stream` | `415`, `Tus-Resumable: 1.0.0`                       |
| PATCH with a missing or invalid `Upload-Offset` | `400`, `Tus-Resumable: 1.0.0`                       |

The rewritten request goes through the normal matcher, so `kobatoCsrfInterceptor` (it requires `X-CSRF-Token`),
`TimeoutHandlerPlugin` and the procedures' middlewares apply unchanged. The `Upload-Expires` value is the record's
`expiresAt` as an HTTP date, written by the `status` and `append` procedures on `context.responseHeaders` (the repo's
way to attach headers to a procedure response); the plugin never writes that header. Every append that grows the file
moves it forward, and it is an upper bound: quota pressure can evict an idle upload earlier (D10, D16).

The oRPC plugin is not the outermost HTTP layer. A `tusResponseMiddleware` is registered before `corsMiddleware` and
decorates every response for either tus base path after `next()`, including an OPTIONS preflight answered by Hono CORS,
an early body-limit `413`, and an install-gate response. Non-OPTIONS responses always gain `Tus-Resumable`; successful
OPTIONS responses gain the capability headers from §4.2 even when the oRPC plugin was never reached. `onErrorHandler`
uses the same header helper for thrown errors. The plugin remains responsible for procedure rewriting and success header
values; the outer helper never overwrites `Upload-Offset`, `Upload-Length`, `Upload-Expires` or
`X-Kobato-Upload-Chunk-Size`.

### 4.3 Error responses

A procedure error keeps its HTTP status and its JSON body and gains `Tus-Resumable: 1.0.0`. Errors produced before or
outside the procedure pipeline receive the same protocol header from `tusResponseMiddleware`/`onErrorHandler`. A HEAD
error has no response body on the wire; the SDK falls back to its status-based localized message when no JSON is
available.

| Status | Cause                                                                                                                                                                                                       | tus-js-client reaction        |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `400`  | `append` called without the plugin-provided stream; malformed input                                                                                                                                         | fail                          |
| `401`  | no session                                                                                                                                                                                                  | fail, resumable after sign-in |
| `403`  | CSRF token missing or invalid                                                                                                                                                                               | fail                          |
| `404`  | unknown id, already claimed, owned by someone else, other scope or kind                                                                                                                                     | fail, not resumable           |
| `409`  | `Upload-Offset` differs from the staged file size; nothing was written                                                                                                                                      | retry, then HEAD              |
| `410`  | expired                                                                                                                                                                                                     | fail, not resumable           |
| `413`  | the request would write past the declared length: before the body is read when `Content-Length` proves it, otherwise at the first chunk that crosses it; bytes below the length are kept and the read stops | fail                          |
| `500`  | unexpected                                                                                                                                                                                                  | retry                         |
| `503`  | total or idle timeout; the client disconnected mid-body; the 30-second wait for the upload's turn ran out (`uploads.error.busy`)                                                                            | retry, then HEAD              |

A PATCH that is rejected before its body is read must still deliver its status to the client and must not leave a socket
or a stream behind (§11, "early rejection"). `@hono/node-server` flushes the response first, then drains an unread body
for at most 500 ms and closes the socket, so nothing is left open; a client that declared a body length it never sends
can observe that close as a reset, which is why the over-limit `Content-Length` cell of the §11 matrix is asserted
in-process.

### 4.4 Semantics

- The offset **is** the size of the staged data file. The file only ever grows: nothing is truncated. Bytes written
  before an interrupted PATCH are kept. A PATCH is refused with `413` before its body is read when `Content-Length`
  shows that `offset` plus the body length passes the declared length; without that header, the first chunk that would
  cross the length stops the read, the bytes below the length stay and the request fails.
- `HEAD`, `PATCH`, `DELETE`, completion claim and expiry deletion on one upload run one at a time. Ownership, scope and
  expiry are checked after the turn is acquired; the offset check happens last, right before writing. Expiry deletion
  re-reads the sidecar and rechecks `expiresAt` after acquiring the turn rather than relying on an earlier directory
  scan. A caller waits at most **30 seconds** (`UPLOAD_TURN_WAIT_MS`) for the turn and then answers `503`; a waiter
  whose own `request.signal` aborts leaves the queue at once. Eviction and the sweep never wait: they skip an upload
  that holds its turn.
- A PATCH with `offset === length` and an empty body answers `204` with the same offset.
- Only clean request-body EOF produces a successful append result. A body-stream failure, total timeout or idle timeout
  closes the file, retains bytes already written and throws; it is never converted into a `204` with a partial offset.
  The client learns that offset through its retry HEAD. A disconnected client may not be able to receive the `503`, but
  the server still treats the append as failed. A client disconnect mid-body is a routine outcome (pause, closed tab):
  the procedure answers `503` like the timeouts and logs it at debug, never as an unexpected error. Any append that grew
  the file moves `expiresAt` forward (§6.1).
- After the last byte, `HEAD` keeps answering `offset === length` until the upload is claimed by a completion procedure
  or expires. A completion that fails for an infrastructure reason leaves the complete upload in place for a direct
  retry (D17). Claim requires exact equality `offset === length`, not merely “not shorter”.

## 5. `packages/api`

### 5.1 Wire constants (`contracts/primitives.ts`)

```ts
export const TUS_VERSION = '1.0.0'
export const TUS_BASE_PATHS = { admin: '/rpc/tus/admin', 'account-setup': '/rpc/tus/account/setup' } as const
export const TUS_APPEND_TIMEOUT_MS = 10 * 60_000
export const UPLOAD_CHUNK_SIZE_HEADER = 'X-Kobato-Upload-Chunk-Size'
export const UPLOAD_MAX_CHUNK_BYTES = 32 * 1024 * 1024
export const UPLOAD_STAGING_MAX_BYTES = 4 * 1024 * 1024 * 1024
export const UPLOAD_STAGING_MAX_COUNT = 1024
export const UPLOAD_MAX_PENDING_PER_OWNER = 8
export const UPLOAD_TURN_WAIT_MS = 30_000
export const UPLOAD_INCOMPLETE_TTL_MS = 72 * 60 * 60_000
export const UPLOAD_COMPLETE_TTL_MS = 7 * 24 * 60 * 60_000
export const UPLOAD_IDLE_EVICTION_MS = 60 * 60_000
export function uploadChunkSize(maxRequestBodySize: number): number
export function uploadFileFacts(file: File): UploadFileFacts
```

`adminUploadKinds` (`z.enum(['image', 'font', 'canvasFont', 'branding', 'maxmind', 'backup'])`) is defined in
`contracts/admin/uploads.ts` and `setupUploadKinds` (`z.literal('setupBackup')`) in `contracts/account/setup.ts`, so the
root module stays audience-free (the `structure-conventions` arch test).

`uploadChunkSize` is a pure function: it rejects a non-positive or non-safe-integer input and otherwise returns
`min(limit, UPLOAD_MAX_CHUNK_BYTES)`. There is deliberately no 1 MiB lower clamp. The configured body limit is already a
positive safe integer, so a chunk always fits both the direct server and the split front's streamed byte counting.

### 5.2 `admin.uploads`

Routes and meta (`rpc/admin/uploads.ts`); all four are `POST` via `defineMutation()`. Every procedure URL in this
document is the served router-key path under `/rpc`, derived directly from the `apiContract` tree keys (for example
`admin.fonts.uploadCanvas` is served at `/rpc/admin/fonts/uploadCanvas`, while `/rpc/admin/fonts/upload` serves
`admin.fonts.upload`):

| Procedure   | Route                      | Meta                                                    |
| ----------- | -------------------------- | ------------------------------------------------------- |
| `create`    | `/admin/uploads/create`    | `requestBodyLimit: 64 KiB`, `error.api.payloadTooLarge` |
| `append`    | `/admin/uploads/append`    | `requestTimeoutMs: TUS_APPEND_TIMEOUT_MS`               |
| `status`    | `/admin/uploads/status`    | none                                                    |
| `terminate` | `/admin/uploads/terminate` | none                                                    |

`create` input is a discriminated union on `kind`, exported as `AdminUploadCreateInput` (and a separate
`SetupUploadCreateInput`). Each variant has `file`:
`{ fileName: 1–255 chars, contentType: ≤ 255 chars, byteLength: non-negative safe integer }`. The complete parsed input,
not an unstructured `Record<string, string>`, is what gets persisted and later returned by a typed claim.

| `kind`       | Extra fields                                                              | Maximum size                | Too-large message             |
| ------------ | ------------------------------------------------------------------------- | --------------------------- | ----------------------------- |
| `image`      | `metadata: uploadImageMetadataSchema` (existing)                          | `settings.upload.maxBytes`  | `images.error.tooLarge`       |
| `font`       | `familyName: string` (same bounds as today)                               | `FONT_MAX_BYTES`            | `fonts.error.packageTooLarge` |
| `canvasFont` | `slot`, either `'og'` or `'calendar'`                                     | `CANVAS_FONT_MAX_BYTES`     | `common.error.uploadTooLarge` |
| `branding`   | `slot: string` (checked by `isBrandingSlot` at create and again at claim) | `BRANDING_UPLOAD_MAX_BYTES` | `common.error.uploadTooLarge` |
| `maxmind`    | none                                                                      | `MAXMIND_MAX_BYTES`         | `common.error.uploadTooLarge` |
| `backup`     | none                                                                      | `BACKUP_FILE_MAX_BYTES`     | `backup.error.uploadTooLarge` |

`create` output: `{ id, uploadUrl, chunkSize, expiresAt }` (ISO date). `status` output: `{ offset, length, chunkSize }`,
with the chunk size recomputed from the current setting. `append` input `{ id, offset }`, output `{ offset }`.
`terminate` input `{ id }`, no output. Every `id` and `uploadId` in a contract is a UUID (`z.uuid()`), and the store
repeats that check before it builds a path, because `append`, `status` and `terminate` are ordinary callable procedures.
`expiresAt` follows the sliding rule in §6.1. The plugin exposes the status chunk size on HEAD as
`X-Kobato-Upload-Chunk-Size`; the SDK updates its next PATCH size in `onAfterResponse`, so lowering the body limit while
an upload is paused does not strand its old ticket.

### 5.3 `account.setup.uploads`

A nested router `uploads` in the existing `accountSetupContract`, with the same four procedures at
`/setup/uploads/{create,append,status,terminate}`, all flagged `installGateExempt: true`. `create` accepts only
`kind: 'setupBackup'` and has `requestBodyLimit: 64 KiB`.

### 5.4 Completion procedures

Inputs change from `{ file, … }` to `{ uploadId, … }`; outputs are unchanged.

| Procedure                    | New input                 | Meta change                                             |
| ---------------------------- | ------------------------- | ------------------------------------------------------- |
| `admin.images.upload`        | `{ uploadId }`            | add `requestBodyLimit: 64 KiB`; timeout unchanged       |
| `admin.fonts.upload`         | `{ uploadId }`            | `requestBodyLimit` → 64 KiB; timeout unchanged (30 min) |
| `admin.fonts.uploadCanvas`   | `{ uploadId }`            | same                                                    |
| `admin.branding.upload`      | `{ uploadId }`            | same                                                    |
| `admin.geoip.upload`         | `{ uploadId }`            | same                                                    |
| `admin.backup.uploadRestore` | `{ uploadId }`            | same                                                    |
| `account.setup.restore`      | `{ uploadId, password? }` | `requestBodyLimit` → 64 KiB; timeout unchanged          |

The kind-specific fields move to `create` (they are needed to describe the upload before any byte arrives); `password`
stays on `account.setup.restore` because it is only used for processing. Each completion procedure rejects an upload
whose `kind` is not its own. The controller obtains the typed create payload from the claim; it does **not** accept
those fields again from the client and does not try to reconstruct them from `{ uploadId }`. Existing behaviour is
explicit: font completion reads `familyName`, image completion reads `metadata`, and branding/canvas completion reads
`slot` from the claimed payload.

### 5.5 Client timeout overrides

`packages/api/src/client/request-timeout.ts` adds both tus base paths with `TUS_APPEND_TIMEOUT_MS`, because the split
front (`packages/sdk/src/forward.ts:99-139`) has no procedure meta to read for them.

## 6. `packages/server`

### 6.1 Staged upload store (`infra/uploads/staged-uploads.ts`)

- Directory `data/uploads/` (new `UPLOADS_DIR` in `infra/data-paths.ts`, created at import like the other data
  directories, with mode `0o700`). Per upload: the data file `data/uploads/{id}` (mode `0o600`) and a sidecar
  `data/uploads/{id}.json`, written with tmp-and-rename. Temporary names are never valid upload ids.
- Sidecar: `{ v: 1, id, scope, ownerKey, payload, createdAt, expiresAt, completedAt? }`, where `payload` is the complete
  parsed `AdminUploadCreateInput | SetupUploadCreateInput`. `kind`, declared length, file facts and kind-specific fields
  are read from that payload rather than duplicated into independently mutable columns. `expiresAt` is sliding: `create`
  sets it to `createdAt` plus `UPLOAD_INCOMPLETE_TTL_MS`; every append that grows an incomplete file resets it to `now`
  plus `UPLOAD_INCOMPLETE_TTL_MS`; the append that completes the file also writes `completedAt` and sets it to `now`
  plus `UPLOAD_COMPLETE_TTL_MS`. `idle` means time since the last append that grew the file, or since `completedAt` for
  a complete upload. `ownerKey` is `viewer.id` for the admin scope and `session.id` for the setup scope; quota keys
  always include `scope`.
- State and reservations are reconstructed from disk, so nothing is lost on restart. In-memory state is only the per-id
  mutexes and one short-lived creation-registry mutex. Both are cleared by `__resetStagedUploadsForTests`, registered
  with `registerProductStateReset` at column 0. The registry mutex is never held while a request body or completion
  processor runs; a per-id mutex is held only by that upload's current operation.

```ts
export function createStagedUpload(input: {
  scope: UploadScope
  ownerKey: string
  payload: AdminUploadCreateInput | SetupUploadCreateInput
}): Promise<StagedUploadRecord>
export function readStagedUpload(id: string): Promise<(StagedUploadRecord & { size: number }) | null> // size = current data file size
export function stagedUploadPath(id: string): string
export interface StagedUploadTurn {
  signal?: AbortSignal // the waiter leaves the queue when it aborts
  waitMs?: number // default UPLOAD_TURN_WAIT_MS; eviction and the sweep pass 0 and skip a busy id
}
export function withStagedUpload<T>(
  id: string,
  run: (record: (StagedUploadRecord & { size: number }) | null) => Promise<T>,
  turn?: StagedUploadTurn,
): Promise<T>
export function appendStagedUpload(
  record: StagedUploadRecord & { size: number },
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
): Promise<number> // only inside that upload's turn
export function removeStagedUpload(record: StagedUploadRecord): Promise<void> // only inside that upload's turn; sidecar first, then the data file
export function sweepStagedUploads(now?: Date): Promise<number>
```

`createStagedUpload` owns the complete admission transaction; there is no separate public count-then-create interface.
Under the creation-registry mutex it scans sidecars and orphan files, enforces the per-`(scope, ownerKey)` count of 8,
the global count of 1024 and the global reserved-byte total of 4 GiB, then creates the empty data file and sidecar.
Declared lengths of committed uploads count as reserved bytes; orphan files count at their actual size. A concurrent
removal can make this scan temporarily over-conservative, but concurrent creations cannot both pass the same quota. Only
after all checks does it write temporary files and rename them into place, with the sidecar renamed last as the commit
point. The creation mutex covers no network or file-body streaming. Admission reclaims before it rejects. When the owner
already has `UPLOAD_MAX_PENDING_PER_OWNER` unclaimed uploads, or the global count or byte total would be exceeded, the
most-idle unclaimed upload is terminated first: the owner's own for the owner cap, any owner's for the global limits. A
candidate must have been idle for `UPLOAD_IDLE_EVICTION_MS` and must not hold its turn; eviction takes the turn with
`waitMs: 0` and never waits. Only when no candidate qualifies does `create` answer `TOO_MANY_REQUESTS`, with
`uploads.error.tooManyPending` for the owner cap and `uploads.error.stagingFull` for a global limit. The evicted
upload's next `HEAD` answers `404` like any removed upload.

`withStagedUpload` is the per-id mutex. `appendStagedUpload` is called inside that turn, opens the data file with
`flags: 'r+', start: currentSize` and pipes the body through a `TransformStream` that stops at a chunk which would cross
`payload.file.byteLength` and aborts when no chunk arrived for 60 seconds. The `Content-Length` check of §4.4 runs
before the pipe opens, and a chunk that crosses the length cancels the read instead of draining the request. Clean EOF
resolves to the file size. A body error, request abort, total timeout or idle timeout rejects after the file is closed;
the bytes already written remain and the procedure maps it by cause: a timeout, an idle abort or an aborted
`request.signal` to `SERVICE_UNAVAILABLE` (503, logged at debug), a crossed length to `PAYLOAD_TOO_LARGE`, anything else
to `500`. Before the error leaves, an append that grew an incomplete file has already rewritten `expiresAt`; the
completing append has also written `completedAt`. There is no truncation and no success result on a failed stream.

### 6.2 Plugin (`http/plugins/tus-upload-handler-plugin.ts`)

```ts
export class TusUploadHandlerPlugin implements StandardHandlerPlugin<HandlerContext> {
  readonly name = '~tus-upload'
  constructor(
    private readonly mounts: readonly {
      basePath: `/${string}`
      procedures: { append: `/${string}`; status: `/${string}`; terminate: `/${string}` }
    }[],
  )
  init(options) {
    return { ...options, routingInterceptors: [this.routing, ...(options.routingInterceptors ?? [])] }
  }
}
export function tusRequestBody(context: Context): ReadableStream<Uint8Array> | undefined
```

The routing interceptor:

1. Find the mount whose `basePath` matches (§4.2); otherwise `next()`.
2. `OPTIONS`: answer `204` with the capability headers.
3. Run the header checks and answer `412`, `415` or `400` directly.
4. For `PATCH`: obtain the body with `request.resolveBody('octet-stream')` (not read) and pass it on the context under
   the symbol that `tusRequestBody` reads.
5. Call `next()` with the rewritten request: `method: 'POST'`, the procedure's url, and a `resolveBody` that returns
   `{ json: … }`.
6. If the result is an error (`status >= 400`), return it with `Tus-Resumable` added. Otherwise build the tus response
   from the procedure output (table in §4.2).

Plugin ordering: no `before`/`after`; it is added to the `plugins` array in `http/app.ts`.

### 6.3 Procedures

| Procedure   | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create`    | Start from an authenticated base implementation and apply the same checks/messages as `requireRole`: `author` is sufficient only for generic images; non-generic image metadata and every other admin kind require `admin`. Validate the complete discriminated payload, including `familyName`, `slot` and the image kind, before admission. Rate limit per IP: `uploadCreate`, 120 per hour, as a middleware ahead of the handler so it can answer before any other check. Check size and, for `image`, MIME type with the existing `checkImageUpload`. `createStagedUpload` atomically enforces the owner count, global count and global reserved-byte quota. When the owner cap or a global limit is reached, the most-idle upload of §6.1 is evicted first; only when nothing is evictable does the owner cap answer `TOO_MANY_REQUESTS`/`uploads.error.tooManyPending` and a global limit answer `TOO_MANY_REQUESTS`/`uploads.error.stagingFull`. Return `{ id, uploadUrl, chunkSize, expiresAt }` with `chunkSize = uploadChunkSize(limits.maxRequestBodySize)`. |
| `append`    | Inside `withStagedUpload`, in this order: reject `NOT_FOUND` for a missing record, a different `scope`, or a different `ownerKey`; `GONE` when expired; `PAYLOAD_TOO_LARGE` when a `Content-Length` header would write past the declared length, before any byte is read; `CONFLICT` when `offset` differs from the file size, the last check before writing; `BAD_REQUEST` when the context carries no stream. Then `appendStagedUpload`. Return its offset only after clean EOF; abnormal stream/timeout failures follow the error table instead of producing a successful partial PATCH. A `Content-Length` that passes the declared length is refused with `PAYLOAD_TOO_LARGE` before the body is read, and every failure is mapped by cause as §6.1 describes.                                                                                                                                                                                                                                                                                                     |
| `status`    | Same checks as `append` without the offset comparison; returns `{ offset, length, chunkSize }` using the current request-body setting.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `terminate` | Same checks; removes the data file and the sidecar.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

Setup scope: the same four, implemented with `implementPublic` and the guard chain of `account.setup.restore` (not
installed, verified setup token). `create` is rate limited per IP with its own bucket `setupUploadCreate`, 5 per hour,
so it does not share attempts with the `restore` completion call. `append`, `status` and `terminate` carry the guard
without a rate limit.

Error descriptors (new keys in the four locale files):

| Code                  | Status | Message key                    |
| --------------------- | ------ | ------------------------------ |
| `NOT_FOUND`           | 404    | `uploads.error.notFound`       |
| `GONE`                | 410    | `uploads.error.expired`        |
| `CONFLICT`            | 409    | `uploads.error.offsetMismatch` |
| `PAYLOAD_TOO_LARGE`   | 413    | `uploads.error.overLength`     |
| `TOO_MANY_REQUESTS`   | 429    | `uploads.error.tooManyPending` |
| `TOO_MANY_REQUESTS`   | 429    | `uploads.error.stagingFull`    |
| `SERVICE_UNAVAILABLE` | 503    | `uploads.error.busy`           |

### 6.4 Completion handlers

A controller resolves `{ uploadId }` through one callback-based module interface, `claimStagedUpload` in
`http/staged-upload-claim.ts`. It is the http-layer wrapper named in the components table: it takes the handler context,
repeats the role checks and maps the store's typed outcome to the localized oRPC errors, because `infra` may not import
`http` (the `server-layers` arch test). The store underneath stays free of http types. The callback receives both the
local file and the typed create payload, and runs while the claim's per-id turn is held:

```ts
type UploadCreateInput = AdminUploadCreateInput | SetupUploadCreateInput
type ClaimedStagedUpload<K extends UploadCreateInput['kind']> = {
  path: string
  fileName: string
  contentType: string
  length: number
  payload: Extract<UploadCreateInput, { kind: K }>
}

claimStagedUpload(
  context,
  { id: input.uploadId, scope: 'admin', kind: 'font', ownerKey: context.viewer.id },
  async ({ path, fileName, payload }) => {
    // payload.familyName is available and narrowed to the font create variant.
  },
)
// Removed when the callback resolves or rejects with a definitive domain error; an infrastructure failure keeps them.
```

`claimStagedUpload` takes the same per-id mutex, then answers `NOT_FOUND` for a missing record, a different `scope`,
`kind` or `ownerKey`, `GONE` for an expired one and `CONFLICT` (`uploads.error.incomplete`) whenever the actual file
size is not exactly the declared length. It repeats kind-specific authorization with the **current** viewer before
invoking the callback: non-generic image metadata and every non-image admin kind require admin, while generic images
allow author. Branding slots are rechecked with `isBrandingSlot`. This is not optional validation left to individual
controllers; the claim interface owns it, so moving fields out of the completion input cannot remove an existing guard.
Setup claims additionally run inside the existing setup guard chain. The claim waits for the turn under the same
30-second bound as every other caller, so a completion retried while the previous callback is still running answers
`503` instead of processing twice.

What happens to the upload when the callback ends depends on how it ended (D17). Success removes the data file and the
sidecar. A **definitive domain rejection**, meaning a `DomainError`, an `ActionFailure` or any other defined 4xx error,
also removes it: bytes that a domain rule rejected are not worth a retry. An **infrastructure failure**, meaning a 5xx,
a timeout, an aborted request or an unexpected exception, leaves the complete upload untouched, so the client's
reconciliation `HEAD` returns `200` with `offset === length` and its retry runs only the completion. A completion
retried after a response was lost following a success still gets `404`; that one case stays in §13. Business validation
still runs inside the callback; moving metadata to create does not skip content validation.

One outcome is checked before the claim, so it never consumes an upload. `admin.backup.uploadRestore` and
`account.setup.restore` call `peekRestoreJobPhase()` (`domains/backup/restore-machine.ts:91`) first and answer
`409`/`backup.error.restoreRunning` while a restore is already running; the client keeps its record and retries the
completion later. The check and the claim are not atomic: a restore that starts in between answers `409` after the
claim, and that upload is consumed. Every guard that is already a middleware, that is CSRF, role, rate limit and the
setup token chain, runs before the claim by construction.

| Kind           | Change in the handler or service                                                                                                                                                                                                           | Completion memory contract                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| backup restore | pass a `File` built from `fs.openAsBlob(path)` to `stageUploadedBackup`. `stageBackup` copies the stream into its own directory, so the tus file is removed when the callback succeeds or parks; only an infrastructure failure retains it | streamed; no source-sized buffer                                                                                       |
| maxmind        | `Reader.open(path)` in a validation helper, then `rename` into place; `uploadGeoipDatabase` takes a path instead of a `File` and no longer writes a second copy                                                                            | installed `maxmind` reads the DB internally: one scoped source buffer ≤ 100 MiB, eligible for release before rename    |
| canvas font    | `copyFile(path, destination)`; `uploadCanvasFont` takes `{ path, fileName, slot }` from the claim                                                                                                                                          | file copy; no source-sized buffer                                                                                      |
| image          | `readFile(path)` replaces `input.file.arrayBuffer()`; `metadata` comes from `claim.payload`; existing image processing and its pixel/dimension limits remain                                                                               | deliberately bounded, not constant-memory: source ≤ 50 MiB, one explicit main-process source read plus existing worker |
| font package   | `readFile(path)` replaces `input.file.arrayBuffer()`; `sourceName` and `familyName` come from the claim                                                                                                                                    | deliberately bounded: source ≤ 60 MiB, one explicit source read plus slicer output                                     |
| branding       | `readFile(path)`; `slot` comes from the claim                                                                                                                                                                                              | source ≤ 2 MiB, one explicit source read                                                                               |

The MaxMind limit is based on the installed `maxmind@5.1.1/lib/index.js:56-69`: `Reader.open(path)` reads the database
into a buffer before constructing the reader. Path-based validation removes the extra `writeFile`, not that allocation.

The last four rows are explicit exceptions to constant-memory **processing**, not to the streaming transfer contract.
They must not be implemented with additional `ArrayBuffer`/multipart copies. §11 measures each at its maximum and
compares it with the existing post-parse handler baseline; backup and canvas font must stay within the flat memory
budget, while image/font/MaxMind/branding must stay within the source bounds above and must not exceed their previous
post-parse processing peak. File names, content types and all kind-specific fields come from the claimed payload, never
from new client-supplied completion fields.

### 6.5 Housekeeping (`infra/uploads/staged-uploads.ts`)

`registerJob({ name: 'uploads.staged-sweep', nextDelayMs: () => 60 * 60_000, run })` (registered at the bottom of
`infra/uploads/staged-uploads.ts`). The run tries to take each candidate's per-id mutex without waiting; a busy id is
skipped. After acquisition it re-reads the sidecar and deletes only if `expiresAt` has actually passed, closing the
scan/delete race. `expiresAt` is the sliding value of §6.1, so an incomplete upload disappears 72 hours after its last
byte and a complete one 7 days after completion. Orphan data files, sidecars without data files and temporary files are
removed only after a one-hour age grace period, so an in-progress atomic create can never be treated as an orphan. Quota
scans include even those fresh orphans by actual size. The module is imported for its side effect from
`bootstrap/start-kobato.ts` and listed in `packages/server/tests/unit/server/infra/job-registry-parity.test.ts`.

### 6.6 Wiring and configuration

| File                               | Change                                                                                                                                                                                                                                                           |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `http/app.ts`                      | add `new TusUploadHandlerPlugin([...])` to `plugins`                                                                                                                                                                                                             |
| `http/middleware-pipeline.ts`      | register `tusResponseMiddleware` before CORS so it also decorates CORS-owned preflights and all early responses                                                                                                                                                  |
| `http/errors.ts`                   | apply the shared tus response-header helper to thrown errors on tus paths                                                                                                                                                                                        |
| `http/api-router.ts`               | mount `admin.uploads` and the setup `uploads` router                                                                                                                                                                                                             |
| `http/middlewares/install-gate.ts` | also pass `/rpc/tus/account/setup` and `/rpc/tus/account/setup/*`                                                                                                                                                                                                |
| `http/middlewares/cors.ts`         | `allowHeaders` += `Tus-Resumable, Upload-Offset, Upload-Length, Upload-Metadata`; expose `Location, Upload-Offset, Upload-Length, Upload-Expires, X-Kobato-Upload-Chunk-Size, Tus-Resumable, Tus-Version, Tus-Extension, Tus-Max-Size`; `allowMethods` += `HEAD` |
| `bootstrap/start-kobato.ts`        | import `@kobato/server/infra/uploads/staged-uploads`                                                                                                                                                                                                             |

No per-route body-limit exemption is added: tus PATCH requests stay under `dynamicBodyLimit`. It both compares a
supplied `Content-Length` with `limits.maxRequestBodySize` and counts streamed bytes when the split front removes that
header. The returned chunk size is never greater than either enforcement path's limit. The store's declared-length limit
remains an independent second check for malicious clients.

## 7. `packages/sdk`

### 7.1 API (`browser/resumable-upload.ts`)

```ts
export interface UploadTicket {
  id: string
  uploadUrl: string
  chunkSize: number
  expiresAt: string
}

export interface ResumeIdentity {
  key: string // stable identity of this logical upload; independent duplicate inserts use distinct keys
  intent: unknown // JSON-safe, complete create intent: familyName/slot/image metadata/etc.; never a password
  ownerKey?: string // stable viewer/session identity when the host knows it
}

export interface StoredUploadRecord {
  v: 1
  scope: 'admin' | 'account-setup'
  key: string // ResumeIdentity.key, so a surface can list what an earlier page left behind before a file is chosen
  ticket: UploadTicket
  fileFacts: { name: string; type: string; size: number; lastModified: number }
  intent: unknown
  sentBytes: number // last acknowledged offset, stored after every successful PATCH
  createdAt: string
}

export interface ResumableUploadStore {
  readonly durable: boolean
  read(fingerprint: string): StoredUploadRecord | null
  write(fingerprint: string, record: StoredUploadRecord): void
  remove(fingerprint: string): void
  listByKey(scope: 'admin' | 'account-setup', key: string): StoredUploadRecord[]
}

export interface ResumableUploadOptions<TOutput> {
  scope: 'admin' | 'account-setup'
  kind: string
  resume: ResumeIdentity
  store?: ResumableUploadStore // defaults to SDK localStorage adapter; tests inject memory storage
  create: (signal: AbortSignal) => Promise<UploadTicket>
  complete: (id: string) => Promise<TOutput>
  onCompleted?: (output: TOutput) => void // also delivers the output when a completion retried after start() rejected succeeds
  fallbackErrorMessage?: string // text for an error that carries no decodable server message; the hook passes t('admin.toast.uploadFailed')
  onState?: (state: UploadState) => void
}

export interface ResumableUpload<TOutput> {
  start(file: File): Promise<TOutput> // resolves with the completion output
  pause(): Promise<void>
  resume(): Promise<void>
  cancel(): Promise<void> // aborts creation or DELETEs a resolved upload
  dispose(): void // releases the retained File, the online listener and every timer; late callbacks become no-ops; the hook calls it on unmount
  getState(): UploadState
  subscribe(listener: () => void): () => void
}

export function createResumableUpload<TOutput>(options: ResumableUploadOptions<TOutput>): ResumableUpload<TOutput>
export function listPendingResumableUploads(options: {
  scope: 'admin' | 'account-setup'
  key: string
}): StoredUploadRecord[]
export function discardResumableUpload(record: StoredUploadRecord): Promise<void> // best-effort DELETE, then the record is removed

// Constants of `browser/resumable-upload.ts`
export const UPLOAD_STALL_MS = 90_000 // a PATCH with no progress for this long is aborted and resumed
export const UPLOAD_CONTROL_REQUEST_TIMEOUT_MS = 30_000 // HEAD, DELETE and the reconciliation probe
```

`browser/resumable-upload-store.ts` owns version validation and the localStorage adapter. Storage access is attempted
only in the browser, when the pending list is read after hydration or when `start` runs, never at module evaluation. A
`SecurityError`/quota write failure switches to the in-memory adapter and sets `state.reloadResumable = false`; existing
in-page pause/retry remains available. Records carry their `scope` and `key` and the adapter keeps a per-key index, so a
surface can list what an earlier page left behind without knowing the file.

`use-resumable-upload.ts` exports `useResumableUpload(options)`, which owns one controller and reads its state with
`useSyncExternalStore`. It keeps the latest options in a ref rather than recreating the controller on every render;
`start(file)` snapshots the current resume identity and callbacks so editing a field cannot mutate an active run. The
`resume.key`, named `resumeKey` in the hook options, is stable per logical target (for example the branding slot or
editor card id), not random per retry. The hook passes a stable `getServerSnapshot` that returns `null`, because no run
exists before `start`, so server markup and the first client render match (the repo hydration rule). It also exposes
`pending`, the records that `listPendingResumableUploads` finds for the surface's `scope` and `key` minus the record of
the controller's own run (matched by `state.uploadId`), read after hydration, so one upload never appears both as the
run and as a pending row, and `discard`, which removes a stale record after a best-effort `DELETE`.

### 7.2 What `start` does

1. Compute a deterministic fingerprint JSON from
   `['kobato-upload-v1', location.origin, resume.ownerKey ?? null, scope, kind, resume.key, canonicalize(resume.intent), file.name, file.type, file.size, file.lastModified]`.
   Canonicalization sorts object keys recursively and preserves array order. Changed metadata or destination therefore
   cannot resume an old ticket. Repeating an identical logical upload resumes it; a caller that needs an independent
   duplicate supplies another key.
2. Dynamic-import `tus-js-client` and build the `Upload` with `fingerprint: async () => fingerprintText` (tus calls
   `.then` on the return value, `lib/upload.js:231-233`, so a bare string would throw inside `start()`),
   `storeFingerprintForResuming: false`, `removeFingerprintOnSuccess: false`, and the CSRF token applied in
   `onBeforeRequest` through a new `getCsrfToken()` export in `browser/client.ts`. The token must not also be passed in
   tus's `headers` option: the XHR stack appends a second value for the same header, so the request carried
   `token, token` and every tus verb answered 403. Built-in URL storage is disabled deliberately: its HEAD 4xx path
   removes entries, including 401.
3. Read the SDK-owned `resumeStore` record for the fingerprint. The versioned record is
   `{ v: 1, scope, key, ticket: UploadTicket, fileFacts, intent, sentBytes, createdAt }`, stored under its own
   encoded-fingerprint localStorage key and validated on read. Its URL must belong to the current origin and expected
   tus base path, its ticket id must match the final URL segment, and its chunk size must be a positive safe integer no
   greater than `UPLOAD_MAX_CHUNK_BYTES`. An expired/corrupt record is discarded, where expiry is the stored
   `expiresAt`. Otherwise set `upload.options.uploadUrl` and `chunkSize` from the saved ticket. In `onAfterResponse`, a
   successful HEAD supplies `X-Kobato-Upload-Chunk-Size`; validate it and replace `chunkSize` before the next PATCH.
   This refreshes the saved ticket after a server limit change. A successful `HEAD` or `PATCH` also carries
   `Upload-Expires`, which overwrites the stored `expiresAt`, because the server moves it forward with every append
   (§6.1); a successful `PATCH` additionally stores the acknowledged offset in `sentBytes`, which is what the pending
   list shows after a reload.
4. If there is no record, call `create(signal)`, validate the returned id/URL/chunk size, persist the record **before
   the first HEAD**, then apply the ticket to the upload. If localStorage is unavailable, keep the ticket in memory for
   pause/retry/sign-in during this page's lifetime and show that reload resume is unavailable; never silently claim
   durable resume.
5. Capture the constructed upload's default `onShouldRetry` before installing the observer wrapper. The wrapper first
   calls that captured predicate with the unchanged `(error, retryAttempt, options)` arguments, updates state only when
   it returns true, and returns its result. `retryDelays` itself is unchanged.
6. `upload.start()`: tus-js-client sends `HEAD`, then `PATCH` per chunk, and calls `onSuccess` when `offset === length`
   (also when the HEAD reports that the upload is already complete). tus success means only that all bytes are present;
   it does not remove the SDK-owned resume record.
7. Phase `processing`, then `complete(id)`, with the id already validated from the ticket. Completion success removes
   the record. Every completion failure (including HTTP `404`/`410` and network failures) first retains the record and
   performs a standalone HEAD probe without invoking tus callbacks. A probe `404`/`410` confirms consumption and removes
   the record; `200` with `offset === length` means only completion is retried, while `200` with a lower offset resumes
   the byte transfer; `401` enters `authRequired`; another HTTP/network failure leaves the record resumable. Preserve
   the original completion error message throughout. This distinguishes a consumed upload, that is a success whose
   response was lost or a definitive domain rejection (D17), from every other outcome: pre-claim 401, CSRF, rate-limit
   and install-gate failures, and infrastructure failures that kept the complete upload. HEAD/PATCH `404`/`410` and
   deliberate cancellation remove the record. Backup's parked-password flow removes it when completion returns the
   existing pending token.

The reconciliation HEAD uses the same origin, `Tus-Resumable` and freshly read CSRF token as tus, includes same-origin
cookies and never follows a redirect to another origin. It reads but does not invoke the upload's success/error hooks.
It is bounded by `UPLOAD_CONTROL_REQUEST_TIMEOUT_MS`; a timeout counts as the network failure of the last table row.

A browser reload creates neither a controller nor a new `File`. After a reload each surface's pending row names the
record it left behind and carries the reselect hint; while a run is paused or has ended resumable, `UploadStatus` shows
the same hint. Selecting the same file invokes this same `start(file)` path and finds the previous URL. Nothing resumes
by itself after a reload: the pending list only names the records that were left behind, and no transfer runs in the
background. The `online` listener auto-resumes only while the controller still holds a `File`. After an in-page sign-in,
`resume()` needs no reselection; after a full-page sign-in, it does.

A controller has one active run. Repeated `start()` with the same file during that run returns the existing promise;
starting a different file is rejected until the current run is paused, cancelled or finished. Each new/resumed run and
every cancel advances a generation id, and callbacks from older generations cannot change state or invoke completion.
Cancelling during `create` aborts its signal; if a late ticket still arrives, the controller best-effort DELETEs it and
leaves final cleanup to the sweep. Pause/resume therefore cannot be completed later by a stale `onSuccess`.

The stall watchdog runs beside every request (D18). `onBeforeRequest` stamps the start of a request and `onProgress`
stamps the last byte. When a PATCH has shown no progress for `UPLOAD_STALL_MS`, or a HEAD or probe exceeds
`UPLOAD_CONTROL_REQUEST_TIMEOUT_MS`, the controller calls `upload.abort()` and then `upload.start()`, which re-HEADs and
continues from the server's offset. A DELETE is bounded by the control timeout but is never aborted and restarted:
cancelling has already removed the record, there is nothing to resume, and the sweep is the backstop. The server's own
60-second idle timeout is left to answer first whenever the connection is alive. Three consecutive watchdog restarts
without an acknowledged byte end the run as `error` with `resumable: true`, the same state as exhausted retries.

### 7.3 State model

```ts
export type UploadPhase =
  | 'idle'
  | 'preparing'
  | 'uploading'
  | 'retrying'
  | 'paused'
  | 'processing'
  | 'success'
  | 'error'
  | 'cancelled'

export interface UploadState {
  phase: UploadPhase
  fileName: string
  totalBytes: number
  sentBytes: number // acknowledged offset plus the bytes of the chunk in flight
  percent: number // floor(sentBytes / totalBytes * 100), at most 99 until the last PATCH is acknowledged
  attempt: number // 0 until the first retry
  retryAt: number | null // epoch ms while retrying
  bytesPerSecond: number | null // average over the last 5 s, null with fewer than two samples
  reloadResumable: boolean // whether the resume record was durably stored, not whether a File survived reload
  uploadId: string | null // the ticket id once it is known (resumed or created), null before
  error: { message: string; status: number | null; resumable: boolean; authRequired: boolean } | null
}
```

| Event                                                | Next state                                                                            |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `start(file)`                                        | `preparing`                                                                           |
| first `onProgress`, or the first PATCH opened        | `uploading`                                                                           |
| `onShouldRetry(error, retryAttempt, …)` returns true | `retrying`, `attempt = retryAttempt + 1`, `retryAt = now + retryDelays[retryAttempt]` |
| next `onProgress` after a retry                      | `uploading`                                                                           |
| `pause()`                                            | `paused` (`upload.abort()`)                                                           |
| `resume()`                                           | `preparing`, then `uploading` (`upload.start()` re-HEADs)                             |
| `cancel()`                                           | `cancelled` (`upload.abort(true)`)                                                    |
| `onSuccess`                                          | `processing`                                                                          |
| completion resolved                                  | `success`                                                                             |
| any completion failure                               | remain `processing` while a standalone HEAD reconciles; preserve the original error   |
| reconciliation HEAD returns `404`/`410`              | `error`, `resumable: false`; record removed                                           |
| reconciliation HEAD returns `200`, offset = length   | `error`, `resumable: true`; record retained and retry invokes completion directly     |
| reconciliation HEAD returns `200`, offset < length   | `error`, `resumable: true`; retry re-enters byte transfer from that offset            |
| reconciliation HEAD returns `401`                    | `error`, `authRequired: true`, `resumable: true`; record retained                     |
| reconciliation HEAD has another HTTP/network failure | `error`, `resumable: true`; record retained because the claim outcome is unknown      |
| `onError` with status `401`                          | `error`, `authRequired: true`, `resumable: true`                                      |
| `onError` with status `404` or `410`                 | `error`, `resumable: false`; the stale storage entry is removed                       |
| `onError` otherwise (retries exhausted, offline)     | `error`, `resumable: true`                                                            |
| `create` rejected with `401`                         | `error`, `authRequired: true`, `resumable: true`                                      |
| `create` rejected otherwise (`403`, `413`, `429`)    | `error`, `resumable: false`; no record was written                                    |
| watchdog restarts a request                          | stays in its phase; `attempt` is not touched                                          |
| third watchdog restart without an acknowledged byte  | `error`, `resumable: true`                                                            |

- `resumable: true` means `resume()` continues from the server's offset **while the controller retains its `File`**.
  Once tus has reported all bytes present and reconciliation returns 200, `resume()` instead retries completion directly
  without rereading the file. The `online` listener calls `resume()` only for an in-memory run; after a reload the retry
  action opens the file picker to recover the record and run identity.
- After an in-page `authRequired`, `resume()` is the same call and only the session cookie changed. A full-page sign-in
  uses reselect-and-resume instead.
- `retry()` is `resume()`. When the run is not resumable it does nothing, and the surface's retry action reselects the
  file and calls `start(file)`. The last `File` is memory only and is released on success, cancellation, terminal
  failure and controller disposal.
- `retryAt` is cleared when the next attempt starts and on pause/cancel/success/error. State reports the actual four
  delays `[0, 1000, 3000, 5000]` using the zero-based callback argument; it never increments first and indexes second.
- A `404`/`410` removes the SDK-owned resume record for both HEAD and PATCH. A `401` never removes it, even though tus's
  disabled built-in URL storage would have done so. Byte-transfer success alone also leaves the record in place; only
  completion/cancel/terminal loss applies the lifecycle rules in §7.2. `cancel()` removes the record first and then
  calls `upload.abort(true)`; a rejected or non-`204` DELETE is ignored, because the record is already gone and the
  sweep is the backstop.
- tus-js-client's `onProgress(bytesSent, bytesTotal)` already includes the chunk start (`lib/upload.js:795-799`), so
  `sentBytes = bytesSent` with no bookkeeping.
- Publication is coalesced. Speed samples are taken on every event, but `onState` runs at most ten times per second and
  always once more with the final value of a chunk, so a 500 MiB upload re-renders about as often as the bar can move.

### 7.4 Error decoding

A `DetailedError` carries the HTTP response. When its body is the oRPC JSON error, it is decoded with
`decodeKobatoRpcResponse`, so `toastApiError` and the localized messages keep working. A body that is not JSON yields
the generic `admin.toast.uploadFailed` text.

## 8. Admin UI (`apps/kobato`)

### 8.1 Components (`ui/design/components/`)

- `upload-progress.tsx`:
  `UploadProgress { percent: number | null; sentBytes; totalBytes; bytesPerSecond; label?: string }`. A native
  `<progress>` element (it carries the `progressbar` role and its value natively; no `value` while `percent` is `null`,
  which renders indeterminate), named after the file through `aria-label` from `label`, with "sent of total" and the
  speed as text outside it. It is never focusable and gets no `tabindex`. No hooks defined inside (repo rule).
- `upload-status.tsx`:
  `UploadStatus { state: UploadState | null; pending?: readonly StoredUploadRecord[]; actions: { pause?; resume?; cancel?; retry?; discard? }; density: 'inline' | 'dialog' }`.
  With `state: null` and a non-empty `pending`, it renders one row per record with `admin.upload.resumeAvailable` and a
  `discard` action, which is what a surface shows after a reload. File name, the phase label, `UploadProgress`, a retry
  countdown while retrying, the error text, and the actions that apply to the phase. Only the phase label and the error
  text sit inside an element with `role="status"` and `aria-live="polite"`; the file name, the bar and the byte counts
  stay outside it, so a screen reader announces state changes instead of every byte count. The retrying label carries a
  countdown that changes every second, so it renders outside the live region: a screen reader hears the next phase label
  rather than a countdown.

Both take everything by props; state comes from the hook.

### 8.2 `useFileUpload` (`ui/design/lib/use-file-upload.ts`)

The options gain `kind`, `scope` (default `'admin'`) and a stable `resumeKey`, passed as `ResumeIdentity.key`, and
`create: (file, fields, signal) => Promise<UploadTicket>`; `submit` is replaced by
`complete: (uploadId, fields) => Promise<TOutput>`. The hook passes `resume.intent = { kind, ...fields }` minus
`password` (§9: a resume identity carries no secret) from exactly the same start-time snapshot used by `create`, so the
fingerprint and actual metadata cannot drift. Surfaces not using this hook provide the equivalent typed intent directly.
The result gains `state: UploadState | null`, `pause`, `resume`, `cancel`, `retry`, `pendingUploads` and `discard`. The
existing `pending` boolean stays and is true while a run is busy (preparing, uploading, retrying or processing). The
`status` object the hook returns for `<UploadStatus {...status} />` carries `state`, `pending` (the same records as
`pendingUploads`, under the component prop's name) and `actions`. A run's error is shown by `UploadStatus` alone and is
never repeated as a toast; the guards keep their toasts, and `onError` now serves the guards only. Existing guards
(`accept`, `maxBytes`, messages) run before `start` exactly as today, and an expired or missing upload's “Start again”
action reruns those guards before creating a replacement.

### 8.3 Surfaces

| Surface                                              | `create`                                                                        | `complete`                                     | UI                                                   |
| ---------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------- |
| `fonts/FontUploadButton.tsx`                         | `admin.uploads.create` `{ kind: 'font', familyName }`                           | `admin.fonts.upload`                           | `UploadStatus` inline in the dialog                  |
| `settings/FontsForm.tsx`                             | `{ kind: 'canvasFont', slot }`                                                  | `admin.fonts.uploadCanvas`                     | inline                                               |
| `branding/BrandingView.tsx`                          | `{ kind: 'branding', slot }`                                                    | `admin.branding.upload`                        | inline                                               |
| `settings/AnalyticsForm.tsx`                         | `{ kind: 'maxmind' }`                                                           | `admin.geoip.upload`                           | inline                                               |
| `design/components/image-edit/UploadImageDialog.tsx` | `{ kind: 'image', metadata }`                                                   | `admin.images.upload`                          | dialog                                               |
| `editor/page-editor-upload.ts`                       | `{ kind: 'image', metadata: { kind: 'generic' } }`                              | `admin.images.upload`                          | Inkling `UploadChrome`, fed by the shared controller |
| `settings/backup/use-backup-restore.ts`              | `{ kind: 'backup' }`                                                            | `admin.backup.uploadRestore`                   | `UploadStatus` inside the existing step panel        |
| `auth/AdminInstallForm.tsx`                          | `account.setup.uploads.create` `{ kind: 'setupBackup' }`, scope `account-setup` | `account.setup.restore { uploadId, password }` | dialog                                               |

- Backup restore: `uploadWithProgress` (the XHR) is replaced by the controller. The `uploading` step of
  `RestoreProgressPanel` renders the complete `UploadStatus`, including phase, error and pause/resume/retry actions; the
  steps after it (`decrypting`, `extracting`, `switching`, `restarting`) and the polling are unchanged. The panel
  remains a domain-specific step layout, not another upload state machine.
- The setup wizard takes the CSRF token from `useDocumentCsrfToken` as it does today.
- Stable resume keys are `font:package` (the family name is part of the intent, not of the key, so the pending rows of
  the font dialog can be listed before a family name is typed), `canvas-font:<slot>`, `branding:<slot>`,
  `maxmind:database`, `image:<canonical metadata target>`, `backup:restore` and `setup:restore`. The editor uses its
  stable card id. All admin/setup surfaces read `pending` after hydration and, for each record, show
  `admin.upload.resumeAvailable` with the file name and the last percent next to a `discard` action; during a run the
  reselect hint appears when `reloadResumable` is true and the storage-unavailable explanation otherwise; none persists
  a `File` in React state storage or `localStorage`. The editor host is the documented exception: it renders only the
  card's own run, because its UI is `UploadChrome` and cannot host the pending rows.
- `UploadStatus` is the only admin/setup upload-state renderer. Inkling's `UploadChrome` is the only editor-card
  renderer and is fed by the same controller state; a new call site may choose a density, not introduce another progress
  model.

### 8.4 Editor contract

`FileUploader.useFileUpload` (`packages/document/src/types/host-integration-config.ts`) gains `progress?: number` on its
returned object, and the `upload` options gain optional `resumeKey?: string`. Inkling passes the stable card/node id as
that key; independent cards inserting the same file therefore cannot claim one another's upload.
`pageEditorFileUploader.useFileUpload` keeps `isLoading`, `errors` and `progress` synchronized from the controller's
external store, not from a second event-accumulation implementation, and uploads the given files one after another.
Inkling renders them only through `UploadChrome` (`ImageCard.tsx:62-85`, `FileCard.tsx:119-122`). The editor
intentionally keeps its compact card presentation instead of importing an app-owned dialog component; this is the one
documented host variant of the shared UI family.

### 8.5 Messages

New keys, in all four locale files under `packages/api/src/floor/i18n/messages/ui/`:

| Key                              | en-US                                                                       |
| -------------------------------- | --------------------------------------------------------------------------- |
| `admin.upload.phase.preparing`   | 'Preparing…'                                                                |
| `admin.upload.phase.uploading`   | 'Uploading…'                                                                |
| `admin.upload.phase.retrying`    | 'Connection lost. Retrying in {seconds}s…'                                  |
| `admin.upload.phase.paused`      | 'Paused'                                                                    |
| `admin.upload.phase.processing`  | 'Processing on the server…'                                                 |
| `admin.upload.phase.success`     | 'Uploaded'                                                                  |
| `admin.upload.phase.cancelled`   | 'Cancelled'                                                                 |
| `admin.upload.phase.error`       | 'Upload failed'                                                             |
| `admin.upload.action.pause`      | 'Pause'                                                                     |
| `admin.upload.action.resume`     | 'Resume'                                                                    |
| `admin.upload.action.startOver`  | 'Start again'                                                               |
| `admin.upload.authRequired`      | 'Sign in again to continue the upload.'                                     |
| `admin.upload.reselect`          | 'Choose the same file again to resume an interrupted upload.'               |
| `admin.upload.reloadUnavailable` | 'Reload resume is unavailable in this browser session.'                     |
| `admin.upload.label.speed`       | '{speed}/s'                                                                 |
| `admin.upload.label.remaining`   | '{time} remaining'                                                          |
| `uploads.error.notFound`         | 'The upload no longer exists. Start the upload again.'                      |
| `uploads.error.expired`          | 'The upload expired. Start the upload again.'                               |
| `uploads.error.offsetMismatch`   | 'The upload resumed from the last confirmed position.'                      |
| `uploads.error.overLength`       | 'The upload is larger than its declared size.'                              |
| `uploads.error.incomplete`       | 'The upload has not finished yet.'                                          |
| `uploads.error.tooManyPending`   | 'Too many uploads are in progress. Finish or discard one and try again.'    |
| `uploads.error.stagingFull`      | 'The server upload staging area is full. Try again later.'                  |
| `admin.upload.resumeAvailable`   | '{fileName} was interrupted at {percent}%. Choose the same file to resume.' |
| `admin.upload.action.discard`    | 'Discard'                                                                   |
| `uploads.error.busy`             | 'The server is still busy with this upload. Try again shortly.'             |

`common.action.cancel` and `common.action.retry` are reused. `images.error.adminOnlyKinds` and
`admin.fonts.upload.httpFailure` are removed together with their last users: the role rule speaks with the message of
`requireRole`, and a tus error carries the server's decoded message instead of a status-to-text mapping.

## 9. Security

- Every tus request carries `X-CSRF-Token` and goes through `kobatoCsrfInterceptor`; there is no CSRF-exempt tus path.
  OPTIONS has no session side effect and follows the protocol's normal unauthenticated capability semantics.
- Ownership is enforced on `append`, `status`, `terminate` and at completion. A mismatch answers `404`, never `403`, so
  an id does not reveal whether it exists. Role and kind-specific metadata authorization run at create and again at
  claim with the current viewer, including the existing non-generic-image admin rule.
- Creation validates the complete typed payload and enforces size, per-owner count, global count and global reserved
  bytes before any byte is accepted. Reservation and creation are serialized, so concurrent requests cannot
  oversubscribe the staging quota. Eviction cannot be aimed at anybody's active work: a candidate must have been idle
  for an hour and must not hold its turn. Every `id` and `uploadId` is validated as a UUID in the contract and again in
  the store before any path is built.
- Each PATCH is bounded by declared length and by `limits.maxRequestBodySize`, both when `Content-Length` is present and
  when the body is streamed without it. A ticket's chunk size never exceeds the latter.
- Resume identities contain no password or other completion secret. The client accepts only previous URLs on the current
  origin and expected scope path, and the server still revalidates owner, scope, kind and expiry on every request.
- Staged files are created with mode `0o600` in a `0o700` directory and are never served. The global quota limits this
  directory, not the separate resources produced by backup processing.
- The setup scope is reachable before install only through the two base-path rules in the gate; its procedures still
  require a verified setup token. Global quotas apply equally to setup sessions, so rotating sessions cannot evade them.

## 10. Operations

- Timeouts: `append` 10 minutes in total, 60 seconds idle; both surface as `503` when the client can still receive a
  response and are retried by the client. A failed stream never returns a successful partial append. Waiting for an
  upload's turn is capped at 30 seconds (`503`, `uploads.error.busy`). Link speed matters at the edges: a 32 MiB chunk
  needs about 54 KiB/s to finish inside the 10-minute total timeout and a 10 MiB chunk about 17 KiB/s. Below that the
  upload still progresses, because each timed-out chunk is kept and resumed through `HEAD`, but it shows a retry every
  10 minutes.
- Disk: `data/uploads/` admits at most 1024 records, 8 per `(scope, owner)`, and 4 GiB of declared/reserved bytes
  globally. An incomplete upload expires 72 hours after its last byte and a complete one 7 days after completion; when a
  limit is reached, the most-idle upload, idle for at least an hour, is evicted before `create` rejects. Reservations
  are conservative until claim/terminate/expiry cleanup, and expired entries can remain until the hourly sweep. This
  bounds the staging directory across owners and setup sessions; operators still need normal free-disk monitoring for
  the rest of `data/`.
- Memory metrics distinguish PATCH transfer from completion processing. The 64 MiB extra-live-memory transfer budget
  applies to a 320 MiB backup (RSS is recorded as a diagnostic, see §11); completion uses the per-kind contracts in §6.4
  rather than claiming that image decoding or font slicing is constant-memory.
- Reverse proxies in front of kobato need request buffering off for PATCH, a body cap of at least the chunk size, and
  HEAD passed through. The split front is tested with its removed `Content-Length`/streamed-body behaviour.
- Logs: the plugin logs each rewrite at debug without logging resume intents; procedure errors go through the existing
  error path. The outer response decorator ensures those logs and error responses do not bypass tus protocol headers. A
  client disconnect mid-PATCH is routine (pause, closed tab): it answers `503` and is logged at debug, never as an
  unexpected error.
- Releases: D5 is a hard cut, so a split front built from this SDK and its backend are released together. While they are
  out of step every upload fails (an old front's `{ file }` is rejected with `400`, a new front's `admin.uploads.create`
  is `404`), and so does an admin tab opened before the deploy until it is reloaded.
- Round trips: in `uploadUrl` mode tus-js-client always begins with `HEAD`, so a fresh upload is create, `HEAD`, `PATCH`
  and complete, four round trips where today there is one. Accepted, because every request but the `PATCH` is small; if
  editor image insertion feels slow behind a remote split front, revisit it with a creation path that skips the `HEAD`.

## 11. Tests

Server:

- Store (`packages/server/tests/it/server/infra/uploads/`): offset after an aborted append, abnormal streams rejecting
  rather than returning success, bytes beyond `length` dropped while earlier bytes are kept, exact-length claim, mutex
  serialization, expiry rechecked under the mutex, orphan grace periods, and restart recovery from sidecars only.
- Admission: 20 concurrent creates cannot exceed the per-owner cap; global byte/count quotas hold across admins and
  setup sessions; zero-byte uploads still consume count; claim/terminate/sweep release reservations; a restart
  reconstructs usage. A same-scope owner cannot be confused with the same raw key in another scope.
- Plugin unit tests: each rewrite, `412`/`415`/`400`, error bodies kept with `Tus-Resumable` added, non-tus paths
  untouched. Full `kobato-app` integration adds CORS-owned OPTIONS, early body-limit `413`, install-gate errors and
  thrown errors, proving every response has the required protocol headers.
- Controller integration through the fully configured app (pattern:
  `packages/server/tests/it/server/http/rpc-canonical-paths.test.ts`): unauthenticated, wrong owner, CSRF missing, over
  the kind limit, over owner/global quotas, expired upload, wrong scope, and setup scope before install without a token.
  Every kind proves its typed payload reaches the existing domain input. Generic images allow author; non-generic images
  reject author at create and at claim, including a role downgrade after bytes finish. Font family, image metadata,
  branding/canvas slot and setup backup payload have explicit regression cases.
- Chunk/body-limit matrix: `maxRequestBodySize` = 1 KiB, 1 MiB − 1, 1 MiB and 100 MiB; files both below and above the
  request limit; direct requests with `Content-Length` and split-front streamed requests without it. Every returned
  chunk fits, a larger file resumes across multiple PATCHes, and an actually over-limit PATCH is rejected. Lower the
  setting while paused and prove the HEAD `X-Kobato-Upload-Chunk-Size` replaces the saved chunk before the next PATCH.
- Early rejection: a `PATCH` rejected before its body is read returns its status and tus headers for bodies of 1 byte
  and of 8 MiB, and leaves no open stream or socket.
- End-to-end with the Node build of tus-js-client against the Hono app, modelled on the spike: create → PATCH → complete
  with byte equality; abort → resume; a new `Upload` plus caller-supplied identical `File` resumes; an already-complete
  `uploadUrl` runs completion only. This pins the routing-interceptor behaviour of the oRPC beta without pretending it
  is a browser reload test. The test adds `tus-js-client` as a devDependency of `packages/server` only; D14's rule that
  `packages/sdk` is its sole runtime consumer is unchanged.
- Memory: one spec per kind, each in a fresh Node process, in a dedicated vitest project that forks workers with
  `--expose-gc` and runs one file at a time. Warm the whole path up once with a small file of the same kind, then take
  the baseline after settled `global.gc()` rounds. The PATCH client runs in a child process so that the measured process
  runs only the server; a client in the same process would dominate the number with its own allocation churn (a streamed
  60 MiB `fetch` body grew the process by more than the file size). The asserted metric is extra **live** memory,
  `heapUsed + external` (`arrayBuffers` is inside `external`), sampled every 2 ms with a minor GC forced every 5 ms so
  that unreclaimed allocation garbage cannot inflate the peak; the tighter cadence also shortened the measured runs. RSS
  is recorded beside it as a diagnostic, not asserted: V8 keeps committed pages in a worker that already holds a few
  hundred MiB, so RSS overstates live growth by an amount that does not scale with the file, while the old multipart
  copies were visible in `arrayBuffers` at twice the file at handler entry (research §6.2). Every spec also measures a
  retained whole-file `readFile` with the same sampler and asserts it shows at least `fileSize - 16 MiB` on both
  metrics, so a whole-file copy cannot hide under the budget. For a source smaller than that slack (branding's 600 KiB
  slot), the probe asserts `fileSize - 256 KiB` on live memory only: a buffer that small reuses resident pages and does
  not move RSS measurably.
- A 320 MiB backup transfer and its streamed completion each stay under 64 MiB extra live memory; the maximum-size
  canvas-font transfer and copy do too. Measure the maximum-size image (50 MiB), font (60 MiB), MaxMind (100 MiB) and
  branding completion separately (branding's largest accepted slot is 600 KiB; the 2 MiB value is only the kind's create
  gate), asserting no source-sized copy beyond the contract in §6.4 and no extra live peak above the same work run
  directly on an on-disk `File` (the post-parse domain-processing baseline), allowing `max(16 MiB, fileSize / 8)` for
  the claim and RPC layer. Record the live and RSS peak for each kind in the test output; do not use the backup result
  as evidence for the other kinds.
- Expiry and eviction: an append that grows an incomplete file moves `expiresAt` to now plus 72 hours, and the
  completing append to now plus 7 days; the sweep removes each at its own `expiresAt`. With 8 unclaimed uploads,
  `create` evicts the owner's most-idle one once it has been idle for an hour and answers `uploads.error.tooManyPending`
  only when all eight were active within the hour. The same holds across owners for the 4 GiB and 1024 limits, evicting
  the globally most-idle candidate before `uploads.error.stagingFull`. A candidate that holds its turn is skipped.
- Turn wait: a second caller on a busy upload answers `503`/`uploads.error.busy` after 30 seconds, and a waiter whose
  request aborts leaves the queue without running its checks.
- Over-length: a PATCH whose `Content-Length` passes the declared length is refused with `413` before a byte is read; a
  chunked PATCH that crosses the length mid-stream keeps the bytes below the length, stops reading and fails.
- Completion outcomes: a definitive `DomainError`/`ActionFailure` removes the upload; a 5xx, a timeout, an aborted
  request and an unexpected exception leave it complete, so a following `HEAD` returns `offset === length`.
  `admin.backup.uploadRestore` with a restore already running answers `409` before claiming and keeps the upload.
- Client disconnect: aborting a PATCH mid-body keeps the acknowledged bytes, answers `503` and writes no error-level
  log.

API:

- Contract tests for the new routers and changed inputs (`packages/api/tests/unit/admin.test.ts`,
  `account-contracts.test.ts`); typed create-payload narrowing, timeout/body-limit meta, and `uploadChunkSize` boundary
  tests, including rejection of invalid limits and the absence of a lower clamp, and that a non-UUID `id` or `uploadId`
  is rejected by every contract that carries one.

SDK:

- Controller tests with tus-js-client's injectable `httpStack`: the full transition table in §7.3, the 99% cap, speed
  estimate, 401 handling, expired upload, and resume with a caller-supplied file after constructing a fresh controller.
  Assert retry delays in exact order 0/1000/3000/5000 and default retry eligibility remains unchanged.
- Fingerprint/store tests: same file with changed font family, image metadata or slot does not resume; independent
  editor card ids do not collide; identical intent resumes; corrupt/expired records and wrong-origin/scope URLs are
  rejected. A HEAD 401 preserves the record for full-page sign-in, while 404/410/cancel remove it. Completion network
  and HTTP failures exercise reconciliation: probe 404 removes, probe 200 retains and retries completion directly, probe
  401 requires auth, and probe failure retains. A successful HEAD also refreshes chunk size after a server limit change.
  Lifecycle tests cover create-time cancellation, a late ticket, repeated start, stale callbacks after
  pause/resume/cancel, and localStorage failure falling back to `reloadResumable: false` without losing in-page resume.
  Stall watchdog: a PATCH with no progress for `UPLOAD_STALL_MS` and a HEAD or probe longer than
  `UPLOAD_CONTROL_REQUEST_TIMEOUT_MS` are aborted and resumed, a DELETE is bounded but never retried, and a third
  restart without an acknowledged byte ends as `error`. Publication: no more than ten `onState` calls per second while
  progress events arrive faster, with the final value of each chunk always published. Record freshness: `expiresAt`
  follows `Upload-Expires` and `sentBytes` follows every successful PATCH. Pending list: `listPendingResumableUploads`
  returns only records of the surface's scope and key, and `discard` removes the record even when the DELETE fails.

UI:

- `UploadProgress`/`UploadStatus` snapshot tests in `apps/kobato/tests/snaps/ui/`; `use-file-upload.test.tsx` extended
  for `create`/`complete`, the shared resume-intent snapshot and pause/resume/cancel/retry, with the reselect hint
  pinned in the `UploadStatus` snapshots. Editor tests prove `UploadChrome` reads the controller-provided progress and
  distinct card ids. After a reload a pending record renders `admin.upload.resumeAvailable` with a working `discard`,
  and the live region contains only the phase label and the error text.
- Real local-browser coverage, against a managed local release pair only and never a production instance, in
  `apps/kobato/tests/browser/resumable-upload.spec.ts`: upload with visible progress, pause, resume, cancel, expiry;
  reload → return to the same surface → reselect the same file → resume; reload with an already-complete upload →
  completion only; full-page sign-in → reselect → resume. Also verify that no automatic resume is claimed before
  reselection (zero tus requests), and stall a PATCH past `UPLOAD_STALL_MS` with network throttling and verify that the
  watchdog restarts it and the transfer completes without user action. The specs use the canvas-font row on the settings
  page and select a real file on disk: the fingerprint includes `lastModified`, and a Playwright buffer file would carry
  a fresh timestamp on every selection, so a buffer can never match its own record. Expiry is exercised by moving the
  stored record's `expiresAt` into the past (server-side expiry is covered by the integration tests). The sign-in
  scenario clears the session, which answers 403 at the CSRF gate rather than 401, so it asserts the observable contract
  — a resumable error, the record retained, a real form sign-in, reselect and resume — rather than the `authRequired`
  wording.
- Update the existing tests that mock the seven procedures.

Arch tests to extend: `rpc-canonical-paths.test.ts` (tus paths), `api-resource-surface.test.ts` and
`public-api-contract.test.ts` (unchanged unless a literal changes), `job-registry-parity.test.ts` (import the sweep
module), `server-wiring-inventory.test.ts` (`registerJob` caller imported from the composition root), and
middleware-order coverage proving `tusResponseMiddleware` precedes CORS.

Tooling: `tools/pack/src/trace/smoke.ts:453,1083` and the suite clients switch to `create` + tus + completion.
Split-front smoke includes a file larger than the configured per-request limit to prove chunking works without
`Content-Length`.

## 12. Order of work

| Phase | Content                                                                           | Done when                                                                                                                 |
| ----- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1     | `packages/api`: constants, contracts, changed inputs                              | contract, typed-payload and chunk/quota boundary tests pass; type errors list every consumer of `{ file }`                |
| 2     | `packages/server`: store, sweep, plugin, controllers, completion handlers, wiring | all server tests in §11 pass, including concurrent quota admission, full-pipeline headers and the per-kind memory matrix  |
| 3     | `packages/sdk`: controller and hook                                               | SDK transition, full-intent fingerprint and lifecycle tests pass; `tus-js-client` absent from SSR; bundle growth recorded |
| 4     | `apps/kobato`: components, `useFileUpload`, the eight call sites, editor contract | snapshot/unit and local-browser tests pass, explicitly including reload/full-page sign-in followed by reselect-and-resume |
| 5     | Tooling and arch tests                                                            | `pnpm run fmt`, `pnpm run lint`, `pnpm run test`, `pnpm run build` pass                                                   |

Phases 1–4 do not build on their own: phase 1 removes `{ file }` from the contracts and phases 2–4 repair the consumers.
The change lands as one branch that is green at the end of phase 5; intermediate phases are not merged.

## 13. Follow-ups and download evolution, deliberately not in this change

- Standard tus creation (`POST` to the base path) for third-party tus clients; the spike shows it is a small addition to
  the plugin.
- Persisting file bytes with IndexedDB or a File System Access handle for automatic reload resume. That is a separate
  privacy, permission and browser-storage-quota design; this change deliberately implements reselect-and-resume only.
- Storing a successful completion's output so that a retry after a lost response returns it instead of `404`. D17
  already keeps the upload on an infrastructure failure; only a response lost after a success still starts over.
- Making the per-kind limits settings. The global staging limits and the expiry and idle thresholds in this design are
  fixed resource-safety constants.

### 13.1 Resumable downloads follow the same separation, not the tus upload wire protocol

tus is not a download protocol. A future resumable download keeps a typed oRPC procedure for authorization, metadata and
audit, and returns a streamed HTTP resource. It does not create a tus upload id and does not pass through
`TusUploadHandlerPlugin`. The shared architectural rule is **typed oRPC control + bounded streaming data + one transfer
state model**, with direction-specific wire protocols.

Reuse the existing modules instead of adding a second range implementation:

- `packages/server/src/http/media-resource.ts` already owns single-range parsing, `200`/`206`, `Content-Length`,
  `Content-Range`, `Accept-Ranges`, ETag/`If-None-Match`, `416` and lazy local-file streams. Extend it with `If-Range`
  and HEAD where needed rather than parsing ranges in a download controller.
- `packages/server/src/http/controllers/admin/backup.controller.ts:199-213` already streams `admin.backup.download`
  through oRPC. It is the first natural admin-download adapter; add `Content-Disposition`, range/validator inputs and
  the shared media response helper without changing its deployed URL.
- S3-backed resources keep the existing redirect approach or issue a ranged upstream request; a redirect must not be
  replaced by a whole-object server buffer. The split front continues to stream the response and must preserve all
  range, validator and length headers needed by the client.

A browser `window.open` download cannot expose deterministic progress or application-controlled resume. A future unified
`TransferStatus` UI therefore requires a fetch/stream-based download adapter and an explicit destination strategy (File
System Access API, OPFS or another host sink), including quota and permission handling. Only when that real adapter is
introduced should the SDK generalize `UploadState` into a directional `TransferState`; this upload change does not add a
speculative download interface. Tests then cover interrupted ranges, validator changes (`If-Range`/`412` or full
restart), `416`, cancellation, byte equality and bounded memory, with the same local-browser prohibition on production
instances.
