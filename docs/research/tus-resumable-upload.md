# Research: tus resumable uploads on top of oRPC

Research notes for a design discussion about replacing whole-`Blob` oRPC uploads with the tus resumable upload protocol,
implemented as an oRPC plugin rather than a separate sub-app.

- Date: 2026-12-08
- Primary sources: the tus protocol spec (https://tus.io/protocols/resumable-upload), tus-js-client v4.3.1 source (git
  tag `v4.3.1`), tus-node-server monorepo source (HEAD, last commit 2026-11-11), the oRPC GitHub issue
  middleapi/orpc#482, the npm tarball of `@orpc/node@2.0.0-beta.55`, and the installed `dist` of
  `@orpc/server@2.0.0-beta.55` / `@orpc/client@2.0.0-beta.55` / `@orpc/shared@2.0.0-beta.55` /
  `@standard-server/*@0.16.0` under this repo's `node_modules`.
- Repo-relative paths are used for cloned sources (cited with the tag/commit); absolute paths are used for installed
  packages, since those are the exact bytes the server runs.
- Cloned repos were placed in a temporary directory (deleted after this research); all conclusions from them are
  recorded here with file paths and line numbers so they can be re-verified against a fresh clone.
- Two things were measured rather than read, on the same date and with the installed packages: the server memory of
  today's multipart upload path (§6.2) and a feasibility spike that drives the real tus-js-client against a tus plugin
  on the installed oRPC (§7). The scratch code was deleted afterwards; the plugin at its centre is reproduced in §7.
- The owner's goals for tus: resumable uploads, visible progress through one UI component, streaming with bounded
  memory, and controllable upload size. §8.1 maps each goal to the part of the design that provides it.
- Superseded in part: the design was pinned afterwards in [the design document](../design/tus-resumable-upload.md). Keep
  §1–§7 as the evidence. Where §8 differs from the design document, the design document wins; the main difference is
  that an upload is created by a typed procedure and the plugin handles only `HEAD`, `PATCH`, `DELETE` and `OPTIONS`.

## Summary of takeaways

1. The tus protocol is small and fully implementable inside an oRPC routing interceptor: POST create (201 + `Location`),
   PATCH append (204 + `Upload-Offset`), HEAD offset query (200, no body), DELETE terminate (204), OPTIONS capabilities.
   Two assumptions in the research brief turned out wrong: **offset mismatch is `409 Conflict`, not `460`** (460 is
   checksum mismatch), and **423 Locked is not in the spec** — it is a tusd convention that tus-js-client treats as
   retryable.
2. oRPC `2.0.0-beta.55` provably supports the design: `StandardHandlerPlugin.init()` receives handler options and can
   prepend a `routingInterceptors` entry that runs **before router matching** and may return
   `{ matched: true, response: { status, headers, body } }` with any status/headers/empty body — exactly the
   short-circuit a tus plugin needs. The raw request body is available as a web `ReadableStream` via
   `request.resolveBody('octet-stream')` before any JSON/binary decoding.
3. `RPC_DEFAULT_ALLOW_METHODS` is `["POST", "PUT", "PATCH", "DELETE"]`; `HEAD`/`OPTIONS` never match a procedure by
   default, and an unknown method+path returns `{ matched: false }` (the repo's Hono pipeline then falls through to
   `next()`). Routing interceptors run for every request passing the `prefix` check regardless of method or path.
4. `TmpFileUploadHandlerPlugin` (the only upload plugin in `@orpc/node@2.0.0-beta.55`; the names
   `MemoryUploadHandlerPlugin`/`NewlineJSONUploadHandlerPlugin`/`TmpFileSavedHandler` do not exist at this version —
   verified against the npm tarball and the orpc repo HEAD) works by replacing `request.resolveBody` inside a routing
   interceptor, spooling uploads to tmp files, and cleaning up when the request finishes. It is a per-request
   body-parser plugin, not a resumable-upload protocol — tus needs a different plugin shape (owns the response, keeps
   state across requests).
5. tus-js-client v4.3.1 (MIT, latest release; `5.0.0-pre3` exists on master) uses **XHR in the browser, not fetch**,
   sends **`Tus-Resumable: 1.0.0` and user `headers` on every request**, resolves the `Location` header **against the
   endpoint URL** (relative Locations are fine), requires `Upload-Offset` in every PATCH response and `Upload-Offset` +
   `Upload-Length` (unless deferred) in HEAD responses, retries on network errors/5xx/409/423 with
   `retryDelays [0, 1000, 3000, 5000]`, and restarts from scratch on other 4xx during resume. It has **no
   `withCredentials` option** (XHR defaults to `false`: cross-site requests carry no cookies; same-origin always does)
   and **no checksum support**.
6. tus-node-server (`@tus/server` 2.4.7, MIT, Node >= 20.19) is usable as a library: the `Server` class exposes
   `handle(req, res)` (Node) and `handleWeb(Request): Promise<Response>` (web-standard), so it can be embedded into Hono
   trivially, or its handlers/DataStore abstractions can be reimplemented. Its `S3Store` maps tus PATCHes onto S3
   multipart parts with a temp-file `StreamSplitter` and a clever "incomplete part" object to survive non-aligned
   offsets and retries; its `FileStore` persists offset implicitly as file size and metadata in a per-upload config
   store.
7. The integration point in this repo is `packages/server/src/http/app.ts:29-39`, where
   `new RPCHandler(apiRouter, { plugins: [...] })` is created and invoked at `app.ts:97` with `prefix: '/rpc'`, falling
   through to `next()` on `matched: false`. A tus plugin attaches there. A plugin that _short-circuits_ tus requests
   bypasses the post-routing `interceptors` (timeout, CSRF) and the procedure middlewares, so it must re-derive policy;
   a plugin that _rewrites tus requests into procedure calls_ keeps all of them (§5).
8. Issue middleapi/orpc#482 (open, enhancement, created 2025-05-09, 12 comments) asks exactly for "tus routes" in oRPC;
   the maintainer said it "could be implemented as a plugin" and later pointed to `TmpFileUploadHandlerPlugin` for
   bigger uploads. There is **no PR, resolution, or published tus plugin** as of 2026-12-08.
9. Today's upload path is expensive, measured (§6.2): oRPC's multipart parse alone holds about **3.2x the file size in
   RSS** before the handler runs, and the handlers' `arrayBuffer()` copy takes it to about **5.2x** (320 MiB file: +1022
   MiB and +1662 MiB). Nothing resumes; a failed request restarts from byte 0.
10. The rewrite shape is verified end to end (§7): a routing interceptor that turns tus verbs into procedure calls
    passed 20/20 checks against the real tus-js-client 4.3.1 on the installed oRPC, including CSRF and auth inheritance,
    pause/resume, reload resume and all error statuses. Server memory stayed at **+20 to +23 MiB regardless of file
    size**.
11. Recommendation (§5, §8): implement tus as an adapter plugin over typed `uploads.*` procedures, stage bytes on the
    local data disk and keep processing in the existing procedures (input `{ file }` → `{ uploadId }`). Do not add
    tus-node-server: its protocol engine only pays off inside a short-circuiting plugin or a Hono mount, and none of its
    stores is needed. The design is checked against the owner's goals (resumable uploads, visible progress through one
    UI component, streaming with bounded memory, controllable size) in §8.1.

## 1. The tus wire protocol

Source: [tus Resumable Upload Protocol v1.0.0](https://tus.io/protocols/resumable-upload) (single page; section headings
cited below) and [tus FAQ](https://tus.io/faq.html). Version 1.0.0, SemVer-stable since 2016-03-25.

### 1.1 Core protocol (all clients and servers MUST implement it)

The core protocol covers resume of an existing upload URL. Creation, termination, etc. are _extensions_ advertised in
the `Tus-Extension` response header.

**HEAD — query the offset** (spec § Core Protocol → Requests → HEAD):

- The server MUST always include `Upload-Offset` (even `0`, even when complete), and MUST include `Upload-Length` if
  known. If the length is deferred it MUST send `Upload-Defer-Length: 1` instead.
- Success is `200 OK` or `204 No Content`. Resource missing: server SHOULD return `404`, `410`, or `403` _without_
  `Upload-Offset`.
- Response MUST carry `Cache-Control: no-store`.

**PATCH — append bytes** (spec § Core Protocol → Requests → PATCH):

- MUST use `Content-Type: application/offset+octet-stream`, otherwise the server SHOULD return
  `415 Unsupported Media Type`.
- The request `Upload-Offset` MUST equal the server's current offset; on mismatch the server MUST respond `409 Conflict`
  without modifying the resource. _(This corrects the framing in the task: 460 is not the offset-mismatch code; see
  §1.4.)_
- Success MUST be `204 No Content` with `Upload-Offset` = old offset + bytes received and stored.
- PATCH against a non-existent resource SHOULD be `404`.
- "The Server SHOULD always attempt to store as much of the received data as possible" — so a PATCH interrupted mid-body
  still advances the offset, and the client discovers the real offset via HEAD. Clients SHOULD send all remaining bytes
  in one PATCH but MAY chunk.
- Both sides SHOULD detect network errors via socket errors/timeouts; a timeout SHOULD be handled by closing the
  connection.

**Early-response question.** The spec does not have an explicit "answer without reading the body" rule; the closest
normative statements are: on `413` for over-size creation (§ Creation → POST: server MUST respond `413` when
`Upload-Length` exceeds `Tus-Max-Size`), and on checksum mismatch the chunk MUST be discarded. The FAQ ("How are
pause/resume handled?") says the server stores uploaded data "as long as no violations against other constraints (e.g.,
checksums) or internal errors occur". In practice tus-node-server (§3) computes the allowed body size from
`Content-Length` _before_ consuming the stream and rejects with 413 without reading the body — evidence that answering
early is normal practice.

**OPTIONS** (spec § Core Protocol → Requests → OPTIONS): successful response (`204` or `200`) MUST contain
`Tus-Version`; MAY contain `Tus-Extension`, `Tus-Max-Size`. Client SHOULD NOT send `Tus-Resumable` and the server MUST
ignore it.

### 1.2 Header rules

- `Tus-Resumable` MUST be in **every request and response except OPTIONS**. If the client's version is unsupported, the
  server MUST respond `412 Precondition Failed` with a `Tus-Version` header and MUST NOT process the request.
- `Upload-Offset`, `Upload-Length` are non-negative integers. `Upload-Defer-Length` value MUST be `1` (any other value →
  `400 Bad Request` on creation).
- `Upload-Metadata` (spec § Creation → Upload-Metadata): comma-separated `key value` pairs, key ASCII without
  spaces/commas, value **Base64-encoded**, keys unique; a key with empty value may omit the space and value. Servers
  SHOULD validate/sanitize metadata to avoid header smuggling.
- `Tus-Version`: comma-separated, sorted by server preference. `Tus-Extension` MUST be omitted if no extensions.
  `Tus-Max-Size` SHOULD be sent if a hard limit exists.
- `X-HTTP-Method-Override` (spec § Core Protocol → X-HTTP-Method-Override): if present, the server MUST interpret the
  header value as the request's method and ignore the actual method. Client SHOULD use it when PATCH/DELETE are
  unavailable.

### 1.3 Creation extension (`creation`)

(spec § Protocol Extensions → Creation)

- Client POSTs to a creation URL with either `Upload-Length` or `Upload-Defer-Length: 1` — exactly one of them. With
  deferred length, the client MUST set `Upload-Length` in the next PATCH once known; once set it MUST NOT change; while
  unknown the server MUST answer HEAD with `Upload-Defer-Length: 1`. Defer support is advertised as
  `creation-defer-length`.
- `Upload-Length: 0` is legal: an immediately complete empty upload.
- Success MUST be `201 Created` with `Location` set to the upload URL. **The URL MAY be absolute or relative.**
- Over `Tus-Max-Size` → `413 Request Entity Too Large` (MUST).

### 1.4 Creation-with-upload (`creation-with-upload`)

Client MAY include upload bytes in the POST body with `Content-Type: application/offset+octet-stream`; server SHOULD
accept as many bytes as possible and MUST include `Upload-Offset` in the 201 response. Client SHOULD send
`Expect: 100-continue` to get early feedback. Depends on `creation`.

### 1.5 Checksum (`checksum`)

- `Upload-Checksum: <algorithm> <base64>` on PATCH; server MUST verify after receiving the whole request. Outcomes:
  `400` (unsupported algorithm), **`460 Checksum Mismatch`** (this is what 460 is for — _not_ offset mismatch), or
  `204`. In the first two cases the chunk MUST be discarded and the offset NOT updated.
- Server MUST support at least `sha1`; algorithms announced in `Tus-Checksum-Algorithm` on OPTIONS. `checksum-trailer`
  advertises trailer support.

### 1.6 Termination (`termination`)

- DELETE on an existing upload: server SHOULD free resources and MUST respond `204 No Content`. Future requests to that
  URL SHOULD get `404` or `410`.

### 1.7 Concatenation (`concatenation`) — parallel uploads

- A _partial_ upload is created with `Upload-Concat: partial`. A _final_ upload is created with
  `Upload-Concat: final;<space-separated partial URLs>`; the client MUST NOT include `Upload-Length` in the final
  creation. Partial metadata is NOT transferred to the final upload; metadata goes on the final creation request.
- Server MUST respond `403 Forbidden` to PATCH against a final upload URL.
- HEAD on a partial MUST contain `Upload-Offset`; HEAD on a final SHOULD NOT contain `Upload-Offset` until concatenation
  finished, then `Upload-Offset == Upload-Length`. HEAD on partial or final MUST echo `Upload-Concat`.
- `concatenation-unfinished` advertises allowing final creation while partials are in progress.
- The server MAY delete partial uploads after concatenation.

### 1.8 Expiration (`expiration`)

- `Upload-Expires` (RFC 9110 datetime) MUST be in every PATCH response if the upload expires, and in the POST response
  if known at creation. Resuming an expired upload: server SHOULD return `404` or `410`; client SHOULD start a new
  upload. FAQ recommends ~one week before deleting unfinished uploads.

### 1.9 Status-code inventory (which are normative)

| Status        | Where                                                                                                                                                                        | Normative?                    |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `400`         | bad `Upload-Defer-Length` value; unsupported checksum algorithm                                                                                                              | spec (SHOULD/MAY-level)       |
| `403`         | HEAD on missing resource (one of 404/410/403); PATCH on final upload                                                                                                         | spec (SHOULD; MUST for final) |
| `404` / `410` | missing/terminated/expired upload                                                                                                                                            | spec (SHOULD)                 |
| `409`         | **offset mismatch on PATCH**                                                                                                                                                 | spec (MUST)                   |
| `412`         | unsupported `Tus-Resumable` version                                                                                                                                          | spec (MUST)                   |
| `413`         | creation larger than `Tus-Max-Size`                                                                                                                                          | spec (MUST)                   |
| `415`         | PATCH without `application/offset+octet-stream`                                                                                                                              | spec (SHOULD)                 |
| `460`         | **checksum mismatch**                                                                                                                                                        | spec (extension; MAY)         |
| `423`         | _not in the spec at all_ — a tusd (Go server) convention for "upload locked" that tus-js-client handles (see §2.4). tus-node-server never emits it (verified by grep, §3.7). | non-normative convention      |

### 1.10 CORS

The spec text itself does not contain a CORS section. Practical CORS requirements come from the implementations:
tus-node-server (§3.2) always emits `Access-Control-Allow-Origin` (default `*`), `Access-Control-Expose-Headers` listing
all tus headers, optional `Access-Control-Allow-Credentials`, and on OPTIONS
`Access-Control-Allow-Methods: POST, HEAD, PATCH, OPTIONS, DELETE` plus `Access-Control-Allow-Headers` including the tus
headers, and `Access-Control-Max-Age: 86400`. tus-js-client's `addRequestId` docs note that the `X-Request-ID` header
"must be allowed by your CORS setup" (tus-js-client v4.3.1, docs/api.md § addRequestId). If uploads are same-origin (our
case), none of this matters.

## 2. tus-js-client

Source read: git tag `v4.3.1` of https://github.com/tus/tus-js-client (repo-relative paths below). Master HEAD is
`5.0.0-pre3`; **4.3.1 is the latest released version** (npm `tus-js-client@latest`). License MIT (`package.json`). Node
`>=18` (`package.json` `engines`); browser target requires `XMLHttpRequest` + `Blob` + `Blob.prototype.slice`
(`lib/browser/index.js:32-35`). The repo is actively maintained (last master commit 2026-12-02).

### 2.1 API surface

From `lib/index.d.ts:9-25` and `lib/upload.js`:

```ts
export class Upload {
  constructor(file: File | Blob | Buffer | Pick<ReadableStreamDefaultReader, 'read'>, options: UploadOptions)
  file
  options
  url: string | null
  static terminate(url: string, options?: UploadOptions): Promise<void>
  start(): void
  abort(shouldTerminate?: boolean): Promise<void>
  findPreviousUploads(): Promise<PreviousUpload[]>
  resumeFromPreviousUpload(previousUpload: PreviousUpload): void
}
```

There is **no `pause()`/`resume()` pair** — pause is `abort(false)`, resume is calling `start()` again (it re-HEADs the
stored `this.url`, `lib/upload.js:420-444`). `abort(true)` additionally sends DELETE (Termination extension) via
`BaseUpload.terminate` (`lib/upload.js:456-486`, `124-158`).

Defaults (`lib/upload.js:11-47`):

```js
const defaultOptions = {
  endpoint: null,
  uploadUrl: null,
  metadata: {},
  metadataForPartialUploads: {},
  fingerprint: null,
  uploadSize: null,
  onProgress: null,
  onChunkComplete: null,
  onSuccess: null,
  onError: null,
  onUploadUrlAvailable: null, // note: NOT `onUploadUrlObtained`
  overridePatchMethod: false,
  headers: {},
  addRequestId: false,
  onBeforeRequest: null,
  onAfterResponse: null,
  onShouldRetry: defaultOnShouldRetry,
  chunkSize: Number.POSITIVE_INFINITY,
  retryDelays: [0, 1000, 3000, 5000],
  parallelUploads: 1,
  parallelUploadBoundaries: null,
  storeFingerprintForResuming: true,
  removeFingerprintOnSuccess: false,
  uploadLengthDeferred: false,
  uploadDataDuringCreation: false,
  urlStorage: null,
  fileReader: null,
  httpStack: null,
  protocol: 'tus-v1',
}
```

Notes on specific options:

- **`endpoint` is a string URL only** (`lib/index.d.ts:28` `endpoint?: string | null`); there is no function form in
  v4.3.1. The docs example is a plain string (docs/api.md § endpoint). The framing question "string vs function" has a
  one-word answer: string.
- **`headers`** are attached to **every** request (POST create, HEAD, every PATCH, DELETE), because `openRequest()`
  applies `options.headers` unconditionally (`lib/upload.js:981-1003`, used for all request types). So a CSRF token in
  `headers` would go out on every tus request, not only creation. For dynamic values use `onBeforeRequest`.
- **`metadata`** is base64-encoded per value and sent **only on the creation POST** (`encodeMetadata`,
  `lib/upload.js:958-962`, used at `_createUpload` line 594-597 and the final-concatenation POST line 385-388).
  docs/api.md § metadata: "when (and only when) creating a new upload".
- **`onUploadUrlAvailable`** fires right after the upload URL is known (create or successful HEAD resume), before data
  is sent (`lib/upload.js:629-631`, `717-719`).
- **`onShouldRetry(err, retryAttempt, options)`** overrides retry decisions; default retries everything except 4xx
  **other than 409 and 423**, and only when the browser is online (`lib/upload.js:1078-1081`).
- **`chunkSize`** default is `Infinity`, i.e. the whole file in a single PATCH. Chunking slices lazily (browser:
  `Blob.slice`, `lib/browser/sources/FileSource.js:11-22`). docs warn: too-small chunks hurt performance and can violate
  server hard limits such as S3's 5 MB part minimum; too-large chunks with a stream input create a big in-memory buffer
  for resume (docs/api.md § chunkSize).
- **`retryDelays`** array length = max attempts; `null` disables retrying (`lib/upload.js:194-198`, `docs/api.md` §
  retryDelays).
- **`parallelUploads`** requires the server **concatenation** extension; partial uploads are created with
  `Upload-Concat: partial` header (`lib/upload.js:342-345`) and the final POST carries
  `Upload-Concat: final;url1 url2 …` (`lib/upload.js:381-391`). Incompatible with `uploadUrl`, `uploadSize`,
  `uploadLengthDeferred` (`lib/upload.js:200-210`).
- **`fingerprint`** default (browser):
  `['tus-br', file.name, file.type, file.size, file.lastModified, options.endpoint].join('-')`
  (`lib/browser/fileSignature.js:17-19`) — used only for urlStorage resumption, never sent to the server.
- **`urlStorage`**: browser default is `localStorage`-backed `WebStorageUrlStorage` when available, else
  `NoopUrlStorage` (`lib/browser/index.js:15`); Node default is `NoopUrlStorage` with an opt-in `FileUrlStorage`
  (`lib/node/index.js:16,38`).
- **`uploadLengthDeferred`** → sends `Upload-Defer-Length: 1` on creation (`lib/upload.js:587-588`) and `Upload-Length`
  on the final PATCH (824-827). Requires finite `chunkSize` and a Reader input.
- **`uploadDataDuringCreation`** → the creation-with-upload extension: the first chunk rides on the POST
  (`lib/upload.js:600-602`) and the response's `Upload-Offset` is honored (641-642).
- **`overridePatchMethod`** → sends `POST` + `X-HTTP-Method-Override: PATCH` instead of PATCH (`lib/upload.js:759-764`);
  requires server support for the override header (spec §1.2).

### 2.2 HTTP stacks — what actually goes on the wire

- **Browser default is XHR, not fetch** (`lib/browser/index.js:8,13`; `lib/browser/httpStack.js:1-9` class
  `XHRHttpStack`). The request body is the sliced `Blob` passed to `xhr.send(body)` (`lib/browser/httpStack.js:53-64`) —
  the browser streams it from disk; no whole-file buffering. Upload progress via `xhr.upload.onprogress`
  (`lib/browser/httpStack.js:38-51`).
- **Cookies/credentials:** there is **no `withCredentials` option** anywhere (verified by grep across lib/ and docs/).
  XHR's default is `withCredentials = false`, so **cross-site tus requests carry no cookies**; same-origin requests
  always carry cookies regardless. The documented workaround is `onBeforeRequest` + `getUnderlyingObject()`: docs/api.md
  § onBeforeRequest (lines 271-286) shows `xhr.withCredentials = true`.
- **Node default** is `http`/`https` core modules (`lib/node/httpStack.js:1-19`), streaming bodies piped through a
  progress transform (`send()`, lines 50-101). No automatic cookie jar in Node either.
- A **custom `httpStack`** (interface `HttpStack.createRequest/getName`, request object with
  `setHeader/send/abort/setProgressHandler/getUnderlyingObject`, `lib/index.d.ts:110-128`) can be supplied — a
  fetch-based stack with `credentials: 'include'` is feasible for cross-origin cookie auth.

### 2.3 Request sequence for a plain non-parallel upload

From `_createUpload` / `_resumeUpload` / `_performUpload` (`lib/upload.js:579-884`):

1. **POST** to `endpoint` with `Tus-Resumable: 1.0.0`, user `headers`, `Upload-Length: <size>` (or
   `Upload-Defer-Length: 1`), optional `Upload-Metadata`. Expects any **2xx** (`inStatusCategory(res.getStatus(), 200)`,
   line 615) and a `Location` header (620-626). `Location` is resolved **against the endpoint URL** with `url-parse`
   (`resolveUrl`, 1089-1091), so relative Locations work and resolution is not against the page URL.
2. **PATCH** to the upload URL with `Tus-Resumable`, `Upload-Offset: <offset>`,
   `Content-Type: application/offset+octet-stream` (802-804), and a chunk of bytes. Response must be 2xx with a
   parseable `Upload-Offset` header, else error "tus: invalid or missing offset value" (`_handleUploadResponse`,
   864-884). Loop until offset == size.
3. On retry after a failure, `start()` re-runs `_startSingleUpload`, sees `this.url` set, and does a **HEAD** to learn
   the offset (661-663), then PATCHes from there. If `offset === length` on HEAD, the upload is treated as already
   complete (721-728).
4. `abort(true)` → **DELETE**; success requires exactly **204** (line 130).

### 2.4 Error handling per status (verified in source)

- HEAD resume returns **423** → error "upload is currently locked; retry later", which the retry logic picks up (423 is
  retryable per `defaultOnShouldRetry`) (`lib/upload.js:674-677`, 1078-1081).
- HEAD returns other **4xx** (404/410/412/403…) → the stored fingerprint/URL is discarded and a **brand-new upload is
  created** via POST, if `endpoint` is set (679-697). So a 412 version mismatch leads to a fresh POST that will also
  fail 412 and surface `onError` — tus-js-client does not implement version negotiation.
- PATCH/POST non-2xx → `DetailedError`; retried while attempts remain if status is not 4xx (except 409/423) and
  `navigator.onLine` is not false; after `retryDelays` is exhausted, `onError` (`shouldRetry`, 1050-1071).
- Network errors (XHR `onerror`, fetch/node equivalents) → same retry path.
- There is **no checksum support**: `Upload-Checksum` never appears in the source (verified by grep). Server checksum
  extension is irrelevant for this client.
- Server extensions required per client feature: creation (always), concatenation (`parallelUploads`),
  creation-defer-length (`uploadLengthDeferred`), creation-with-upload (`uploadDataDuringCreation`), termination
  (`abort(true)`/`terminate`).

### 2.5 What the server must provide (client-visible contract)

- POST creation: any 2xx + `Location` (absolute or relative). `Tus-Resumable` is not _read_ by the client, but must be
  present for spec compliance.
- PATCH: any 2xx + integer `Upload-Offset`.
- HEAD: any 2xx + integer `Upload-Offset`, plus `Upload-Length` unless the upload used deferred length (parse error
  otherwise, `lib/upload.js:707-715`).
- DELETE: exactly 204 (`lib/upload.js:130`).
- Anything else (statuses like 409/413/460/5xx) just flows into the retry/onError logic above.

## 3. tus-node-server

Source read: https://github.com/tus/tus-node-server monorepo at HEAD (last commit 2026-11-11; actively maintained).
Packages: `@tus/server` 2.4.7, `@tus/file-store` 2.1.2, `@tus/s3-store` 2.1.0, plus `@tus/utils`, `@tus/azure-store`,
`@tus/gcs-store`. License MIT (`packages/server/package.json`, LICENSE files). Node requirement `>=20.19.0`
(`packages/server/package.json` `engines`). Runtime deps of `@tus/server` are small: `@tus/utils`, `debug`,
`lodash.throttle`, `srvx` (`packages/server/package.json` `dependencies`). Repo-relative paths below.

### 3.1 The `Server` class and entry points

`packages/server/src/server.ts`:

- Constructor requires `options.path` and `options.datastore`; default `locker` is `MemoryLocker`, `lockDrainTimeout`
  3000 ms, `postReceiveInterval` 1000 ms (lines 63-91). It instantiates per-method handler objects
  `{GET, HEAD, OPTIONS, PATCH, POST, DELETE}` (93-102) and re-bubbles their events.
- **`handle(req: http.IncomingMessage, res: http.ServerResponse)`** — Node style (130-134); wraps the request in srvx's
  `NodeRequest` and sends the web `Response` back via `sendNodeResponse`.
- **`handleWeb(req: Request): Promise<Response>`** — web-standard (136-138). _Any_ fetch-style framework (including
  Hono) can mount this directly.
- `server.get(path, handler)` registers custom GET routes (126-128); tus protocol proper does not use GET.
- `listen(...)` creates an `http.Server` (296-298); `cleanUpExpiredUploads()` delegates to the store (300-306).

### 3.2 Request pipeline (method → handler routing)

`handler()` (server.ts:140-252):

1. GET dispatches first, **without** requiring `Tus-Resumable` and without CORS headers (176-181, comment 188-190).
2. Response headers always get `Tus-Resumable: 1.0.0` (186; `TUS_RESUMABLE` in `packages/utils/src/constants.ts:114`).
3. CORS is set **before** validation "so browsers treat 412/400 as readable responses, not network failures" (188-204):
   `Access-Control-Allow-Origin` from `allowedOrigins` (default `*`), `Access-Control-Expose-Headers` = all tus headers
   (`EXPOSED_HEADERS`), `Access-Control-Allow-Credentials: true` when `allowedCredentials`.
4. Any non-OPTIONS request missing `Tus-Resumable` → **412** "Tus-Resumable Required" (206-208).
5. Every header is run through `validateHeader` (`validators/HeaderValidator.ts`); invalid → 400 (211-234). Content-Type
   is only validated for PATCH (222-224).
6. Dispatch to the method handler; errors map through `onResponseError` then a default `status_code`/`body` (157-174).
   Unknown method → 404 "Not found" (251).
7. If the request was aborted (client disconnect detected via srvx/node `req.once('error')`, 148-155), the response gets
   `Connection: close` (241-246).

Handlers (`packages/server/src/handlers/`):

- **PostHandler** (`PostHandler.ts`): rejects `Upload-Concat` unless store has concatenation (39-41); requires exactly
  one of `Upload-Length`/`Upload-Defer-Length` (54-56); parses `Upload-Metadata` with `Metadata.parse` → 400 on failure
  (58-65); calls `namingFunction` (default `Uid.rand` = `crypto.randomBytes(16).toString('hex')`, 23-33 +
  types.ts:71-81); enforces `maxSize` → 413 (75-83); fires `onIncomingRequest`, `onUploadCreate` (85-106); acquires the
  per-id **lock** (108); `store.create()` then emits `POST_CREATE` with the generated URL (121-124); if
  `Content-Type: application/offset+octet-stream` is present it streams the POST body into the store
  (creation-with-upload, 129-135) and sets `Upload-Offset`; `Location` is only attached when status is 201 or 3xx
  (178-184).
- **PatchHandler** (`PatchHandler.ts`): missing `Upload-Offset` → 403 `MISSING_OFFSET` (21-23); missing `Content-Type` →
  403 `INVALID_CONTENT_TYPE` (28-31) _(spec says 415 SHOULD; this implementation uses 403)_; expired upload → **410**
  `FILE_NO_LONGER_EXISTS` (50-61); **offset mismatch → 409** `INVALID_OFFSET` (63-69); deferred-length declaration via
  `Upload-Length` header → `declareUploadLength` (72-95); body size computed from `Content-Length` **before** reading
  the stream (`calculateMaxBodySize`, `BaseHandler.ts:243-280`) — over-size → **413** without consuming the body;
  streams the body through a `PassThrough` proxy and a `StreamLimiter` into `store.write` (`BaseHandler.ts:146-229`), so
  an aborted client still leaves stored bytes behind; response 204 + `Upload-Offset` (105-113); on completion fires
  `onUploadFinish` and `POST_FINISH`.
- **HeadHandler** (`HeadHandler.ts`): 200 with `Cache-Control: no-store`, `Upload-Offset`, `Upload-Length` or
  `Upload-Defer-Length: 1`, and echo of `Upload-Metadata` (40-65). Expired → 410. Note it constructs
  `new Response('', …)` — empty string body.
- **OptionsHandler** (`OptionsHandler.ts`): 204 + `Tus-Version: 1.0.0`, `Tus-Extension` from `store.extensions`,
  `Tus-Max-Size`, and CORS preflight headers `Access-Control-Allow- Methods: POST, HEAD, PATCH, OPTIONS, DELETE`,
  `Access-Control-Allow-Headers`, `Max-Age: 86400` (10-23).
- **DeleteHandler** (`DeleteHandler.ts`): optional `disableTerminationForFinishedUploads` → 400; `store.remove(id)`;
  204 + `POST_TERMINATE` event (15-31).

### 3.3 `DataStore` interface and `Upload` model

`packages/utils/src/models/DataStore.ts` — abstract class, all methods technically optional but realistically required:

```ts
class DataStore extends EventEmitter {
  extensions: string[] = [] // advertised in OPTIONS Tus-Extension
  create(file: Upload): Promise<Upload> // POST
  write(stream: Readable, id: string, offset: number): Promise<number> // POST/PATCH → new offset
  getUpload(id: string): Promise<Upload> // HEAD (and PATCH re-read)
  remove(id: string): Promise<void> // DELETE
  declareUploadLength(id: string, length: number) // deferred length
  deleteExpired(): Promise<number>
  getExpiration(): number
}
```

`packages/utils/src/models/Upload.ts` fields: `id`, `size?` (undefined = deferred), `offset`,
`metadata?: Record<string, string | null>`, `creation_date`, `storage?: { type, path, bucket? }`. Metadata
parse/stringify (`Metadata.ts`) implements the spec's key/Base64-value format and rejects invalid keys/values (7-57).

### 3.4 Events / hooks

`packages/utils/src/constants.ts:102-111`: `POST_CREATE`, `POST_RECEIVE` (throttled by `postReceiveInterval`),
`POST_FINISH`, `POST_TERMINATE`. Options-level hooks (`packages/server/src/types.ts`): `onUploadCreate` (may patch
metadata; throw → abort, 108-111), `onUploadFinish` (may override `status_code`/`headers`/`body` — the doc comment notes
the spec only allows 204 + no body but most clients tolerate more, 113-130), `onIncomingRequest(req, uploadId)` (138),
`onResponseError` (140-153). Other options: `maxSize` (number or per-request fn), `relativeLocation`,
`respectForwardedHeaders`, `generateUrl`, `getFileIdFromRequest`, `namingFunction`,
`allowedOrigins/allowedHeaders/ exposedHeaders/allowedCredentials`, `disableTerminationForFinishedUploads`.

### 3.5 Locking / concurrency

- `Locker`/`Lock` interfaces: `packages/utils/src/models/Locker.ts` — `lock(signal, cancelReq)` where `cancelReq` is a
  callback invoked on the _current holder_ when another request wants the lock (graceful drain), `unlock()`.
- `MemoryLocker` (`packages/server/src/lockers/MemoryLocker.ts`): in-memory map, default acquire timeout 30 s
  (`acquireLockTimeout`), after which the acquiring request fails with `ERR_LOCK_TIMEOUT` (**500**, constants.ts:44-47).
  The holder receives `requestRelease()` which triggers `context.cancel()` → delayed abort (`BaseHandler.ts:134-144`,
  `server.ts:308-340`).
- Locks are per upload id and per **server process** — multi-instance deployments need a distributed Locker or sticky
  sessions (FAQ "How do I scale tus?" says the same).

### 3.6 KeyValueStore abstraction

`packages/utils/src/kvstores/Types.ts`:

```ts
export interface KvStore<T = Upload> {
  get(key: string): Promise<T | undefined>
  set(key: string, value: T): Promise<void>
  delete(key: string): Promise<void>
  list?(): Promise<Array<string>>
}
```

Implementations: `MemoryKvStore`, `FileKvStore`, `RedisKvStore`, `IoRedisKvStore`
(`packages/utils/src/kvstores/index.ts`). Used by S3Store to cache the `.info` metadata
(`MetadataValue = { file: Upload, 'upload-id': string, 'tus-version': string }`) and to make `deleteExpired` listable.
The FileStore uses its own `Configstore` (JSON file per upload id in the upload directory) instead.

### 3.7 FileStore — offset persistence

`packages/file-store/src/index.ts`: extensions
`creation, creation-with-upload, creation-defer-length, termination, expiration` (37-43). `create()` writes an empty
file + configstore entry (70-80). **`write()` opens `fs.createWriteStream(path, { flags: 'r+', start: offset })` and
pipes through a byte counter, returning `offset + bytes_received` (97-128)** — so partial writes survive interrupted
requests. **`getUpload()` derives the offset from `fs.stat(path).size` and size/metadata from the configstore
(130-165)** — the offset _is_ the file length; no separate offset record. `remove` unlinks file + config entry.
`deleteExpired` iterates the configstore list and removes unfinished uploads older than `expirationPeriodInMilliseconds`
(179-230).

### 3.8 S3Store — mapping tus offsets to S3 multipart

`packages/s3-store/src/index.ts` (doc comment at lines 77-109 describes the design; modeled on tusd's s3store):

- On `create()`: `CreateMultipartUpload` + a `${id}.info` S3 object holding JSON metadata (581-613, 166-179). Metadata
  is cached in a `KvStore` (default `MemoryKvStore`) — **a multi-instance deployment must inject a shared cache** (e.g.
  RedisKvStore) or accept stale-offset reads.
- Defaults: `preferredPartSize` 8 MiB, `minPartSize` **5 MiB** (S3's minimum for non-final parts), `maxMultipartParts`
  10 000, `maxUploadSize` 5 TiB, part-upload concurrency semaphore 60 (110-146). `calcOptimalPartSize` grows the part
  size when the upload would exceed 10 000 parts (551-574).
- Each `write()` (one PATCH): list existing parts (offset = Σ part sizes), download any "incomplete part", then push the
  incoming stream through a **`StreamSplitter`** that writes each `calcOptimalPartSize`-sized chunk to a **temp file on
  disk** and uploads it as the next part (377-476). Chunks smaller than `minPartSize` that are not final are stored as a
  standalone object `${id}.part` via `putObject` (418-422, 263-275).
- **Non-aligned offsets / retried chunks:** on the next write the incomplete part is downloaded to a temp file, deleted
  from S3, and _prepended_ to the new stream via `MultiStream`, so the client-visible offset (parts + incomplete part
  size) stays exact (626-671, `getUpload` 673-711). A retry from the reported offset therefore re-transmits only bytes
  not yet part-ified.
- When offset reaches declared size: re-list parts, `CompleteMultipartUpload`, tag the info object complete, clear cache
  (658-668). Zero-byte uploads get a single empty part because S3 requires ≥1 part (482-491).
- `remove()`: `AbortMultipartUpload` + delete `{id, id.info, id.part}` objects (725-751).
- `deleteExpired()`: `ListMultipartUploads`, filter by initiated date, abort them and delete `.info`/`.part` objects in
  batches of 1000 (763-850). Note expiration here relies on the multipart-upload listing; finished uploads are not
  "expired".
- Caveat: a _missing_ multipart upload in `getUpload` is treated as "complete" for compatibility (693-701) — a HEAD
  right after complete→object-deleted looks finished.
- tus offsets and S3 parts are different granularities: tus-js-client's `chunkSize` is independent; the splitter
  re-chunks to S3 part size. Small client chunk sizes work but each PATCH spawns at least one S3 request plus temp-file
  I/O.

### 3.9 Framework embedding

`packages/server/README.md` documents **Express** (`uploadApp.all('*', server.handle.bind (server))`, lines ~374-393),
**Koa** (dispatch on raw `req/res` for `/files/*`, ~395-424), **Fastify** (register a no-op content-type parser for
`application/offset+octet-stream` and call `tusServer.handle(req.raw, res.raw)`, ~426-469), **Next.js**
(`export const GET/POST/ PATCH/DELETE/OPTIONS/HEAD = server.handleWeb`, ~520-525), and **Elysia** via `handleWeb`
(~530-543). **There is no official Hono example**, but since `handleWeb(Request)` returns a web `Response`, a Hono route
`app.all('/tus/*', (c) => tusServer.handleWeb(c.req.raw))` is the direct equivalent — the server never reads Node-only
APIs in that path except the srvx node-runtime guard, which is optional. The GET handler and `handle()`'s
`req.runtime.node` escape hatch only matter for the Node entry point.

### 3.10 Reusability as a library

- The handlers are classes constructed with `(store, options)` — usable standalone, though not exported from
  `packages/server/src/index.ts` (which exports `Server`, `types`, lockers, and re-exports `@tus/utils`). The
  `DataStore`/`Upload`/`KvStore`/`Locker` abstractions are exported and clean to reuse against our own storage backends.
- A custom `DataStore` over the repo's storage layer is therefore a supported configuration — `@tus/server` + custom
  store is exactly what `datastore` is for.

## 4. The oRPC side

### 4a. Issue middleapi/orpc#482

Source: https://github.com/middleapi/orpc/issues/482 (read via the GitHub API on 2026-12-08; note the repo history:
`unnoq/orpc` now redirects to the maintainer's renamed account `dinwwwh/orpc`, while `middleapi/orpc` is the org repo
where the issue lives).

- Title: "Better File Upload/Download operations in oRPC thanks to builtin integration of TUS". State: **open**, label
  `enhancement`, opened 2025-05-09 by `theoludwig`, 12 comments.
- Ask: let an oRPC route be a "tus route" so `tus.Upload` clients can call it with type-safety and middleware;
  motivation is resumability and progress for big files. The body claims oRPC encodes files in base64 ("haven't
  tested").
- Maintainer (`dinwwwh`, 2025-05-10): "1. We don't use Base64 for file uploads/downloads in oRPC. Instead, we transmit
  raw binary data + optionally combined with multipart/form-data when needed … 2. This feature could be implemented as a
  plugin. I'll make a note of it and evaluate the approach soon."
- 2025-06-26 maintainer links the docs page https://orpc.unnoq.com/docs/advanced/extend-body-parser (custom body parsing
  as the escape hatch).
- 2026-08-15 maintainer: "In v2 we can use `import { TmpFileUploadHandlerPlugin } from '@orpc/node'` to increase upload
  ability!"
- 2026-12-08 (`syhily`, i.e. this repo's owner): "`TmpFileUploadHandlerPlugin` is easy to implement. But I still want
  some official plugin for getting the tus integrated into the oRPC. WDYT".
- **No PR, linked issue, resolution, or shipped tus plugin exists.** Other commenters (franciscohermida, tresorama,
  JSteunou) report running tus alongside tRPC/Fastify or asking about multi-file forms. One 2026-07 comment thread is
  about OpenAPI spec generation for `z.file()` (off-topic for us; maintainer redirected it to a new issue).

### 4b. `@orpc/node` upload plugins at 2.0.0-beta.55

Source: npm tarball `@orpc/node/-/node-2.0.0-beta.55.tgz` (extracted in the temp dir; paths below are `package/dist/…`).
**Important correction to the task framing:** at this version `@orpc/node` exports exactly three plugins —
`TmpFileUploadHandlerPlugin`, `StaticFileHandlerPlugin`, `BatchResponseCompressionHandlerPlugin` (`dist/index.d.ts`).
There is **no `MemoryUploadHandlerPlugin`, no `NewlineJSONUploadHandlerPlugin`, no `TmpFileSavedHandler`** — verified by
listing the tarball and grepping the orpc repo HEAD (clone of `dinwwwh/orpc`, commit `2b2e28c`, `packages/node/src/`),
which contains the same three plugins only. Those names must come from another version or were mis-remembered.

`TmpFileUploadHandlerPlugin` (`dist/tmp-file-upload-handler-plugin.{d.ts,js}`):

- Implements `StandardHandlerPlugin<T>` with `name = "~tmp-file-upload"`, `after = ["~batch"]`,
  `before = ["~request-limit", "~request-compression"]` (ordering hints, see §4c/4d).
- `init(options)` returns `{ ...options, routingInterceptors: [interceptor, ...options.routingInterceptors] }` — i.e. it
  **prepends a routing interceptor** that wraps the request. Inside, it replaces `request.resolveBody` with its own
  `resolveBody(interceptorOptions, hint, tmpFiles)` before calling `next({..., request: { ...request, resolveBody } })`.
  It does **not** short-circuit; the procedure pipeline still runs.
- Body handling: hint `form-data` → custom streaming multipart parser (`dist/multipart.js`); non-file parts and part
  headers are budgeted against `maxBodySize.memory`; file parts are streamed and spooled. Hint `file` → streamed and
  spooled. `json`/`url-search-params` → byte-counted and re-parsed. `octet-stream`/event-stream → counted against
  `maxBodySize.stream`.
- Spooling: `UploadWriter` buffers chunks in memory until either `spoolThreshold` (default 64 KiB) is exceeded or the
  memory budget runs out, then creates a per-request tmp directory (`mkdtemp(path.join(tmpDir, 'orpc-upload-'))`) and
  appends chunks with `appendFile` (self-contained appends, "at most one transient file descriptor per in-flight
  write").
- The handler receives a normal `File` for small uploads or a **`TmpFile`** —
  `class TmpFile extends File { readonly path: string }` backed by `fs.openAsBlob`, so content is read lazily from disk.
  `maxBodySize: { memory, file, stream }` is **required** (all three limits, fixed or per-request resolver); over-limit
  → `ORPCError('PAYLOAD_TOO_LARGE')` by default.
- Cleanup: tmp directory is removed in a `finally` when the interceptor finishes; if a tmp file is in use and the
  response body is an async iterator or `ReadableStream`, cleanup is deferred to the body's `onFinish` hook ("A
  streaming response body … keeps them alive until it completes").
- On the wire, nothing changes: the client still sends the standard oRPC bodies (multipart or raw binary). So this
  plugin raises the _size ceiling_ of one-shot uploads but provides **no resumability, no offset state, no progress
  across requests** — tus semantics are out of its scope.
- Documented caveat: `openAsBlob`-backed `TmpFile` misbehaves above 2 GiB (`size` truncated above 4 GiB, `slice()`
  unreliable above 2 GiB); for such files read `TmpFile.path` directly (d.ts remarks).

`StaticFileHandlerPlugin` (`dist/static-file-handler-plugin.js`) is the other instructive precedent: its routing
interceptor calls `await next()` first and only serves a file when `result.matched === false` and method is GET/HEAD — a
_fallback_ response-owner. It also shows how a plugin builds a `StandardResponse` manually (`{ status, headers, body }`
with a `toWebReadableStream(createReadStream(...))` body) and ordering hints (`after: ["~tracing"]`,
`before: ["~head-method"]`).

### 4c. The plugin contract in installed `@orpc/server@2.0.0-beta.55`

Installed package: `/Users/Yufan/Developer/Business/syhily/kobato/packages/server/node_modules/@orpc/server/dist/`
(cited below as `@orpc/server/dist/…`; identical copy in
`/Users/Yufan/Developer/Business/syhily/kobato/node_modules/.pnpm/@orpc+server@2.0.0-beta.55/`).

**The plugin interface** — `adapters/standard/plugin.d.ts:10-32`:

```ts
export interface StandardHandlerPlugin<T extends Context> extends OrderablePlugin {
  init?(options: StandardHandlerOptions<T>): StandardHandlerOptions<T>
}
```

`OrderablePlugin` = `{ name: string; before?: string[]; after?: string[] }` (see `@orpc/shared/dist/plugin.js`
`sortPlugins`: topological sort of `init()` calls by name references; `before: ["x"]` means "my init runs before x's
init"; circular deps throw).

**Handler options the plugin transforms** — `adapters/standard/handler.d.ts:43-65`:

```ts
export interface StandardHandlerOptions<TContext extends Context> {
  routingInterceptors?: StandardHandlerRoutingInterceptor<TContext>[]
  interceptors?: StandardHandlerInterceptor<TContext>[]
  clientInterceptors?: ProcedureClientInterceptor<TContext, Schema<unknown>, ErrorMap>[]
  plugins?: StandardHandlerPlugin<TContext>[]
}
```

with (`handler.d.ts:23-37`):

```ts
export type StandardHandlerHandleResult = { matched: true; response: StandardResponse } | { matched: false }
export interface StandardHandlerRoutingInterceptorOptions<T> {
  prefix?: `/${string}`
  context: T
  request: StandardLazyRequest
}
export type StandardHandlerRoutingInterceptor<T> = Interceptor<
  StandardHandlerRoutingInterceptorOptions<T>,
  Promise<StandardHandlerHandleResult>
>
```

**Hook order and semantics** — `adapters/standard/handler.js:20-46`:

```js
async handle(request, options) {
  const { prefix } = options;
  if (prefix && !matchesHttpPathPrefix(request.url, prefix)) return { matched: false };
  const context = await value(options.context, request);
  return intercept(this.routingInterceptors, { context, prefix, request },
    async ({ context, prefix, request }) => {
      const matchedOrNot = await runWithSpan("find_procedure",
        () => this.codec.resolveProcedure(request, { context, prefix }));
      if (!matchedOrNot) return { matched: false };
      ...
```

So `routingInterceptors` run for **every request that passes the prefix check, before router matching**, in a nested
`Interceptor` chain (`next()`-style). This answers the three design questions:

1. **Take over the raw body as a stream before decoding** — yes. `StandardLazyRequest`
   (`/Users/Yufan/Developer/Business/syhily/kobato/node_modules/.pnpm/@standard-server+core@0.16.0/node_modules/@standard-server/core/dist/types.d.ts:41-51`)
   exposes `resolveBody(hint?)`; with hint `'octet-stream'` the fetch adapter returns the raw web `ReadableStream`
   untouched
   (`/Users/Yufan/Developer/Business/syhily/kobato/node_modules/.pnpm/@standard-server+fetch@0.16.0/node_modules/@standard-server/fetch/dist/body.js:33-35`
   — `return re.body ?? new ReadableStream(...)`). JSON/form/file decoding only happens if a later consumer calls
   `resolveBody()` with those hints. A routing interceptor can also simply never call `resolveBody` and use
   `request.url/method/headers/signal` only.
2. **Short-circuit with a custom response** — yes. Return
   `{ matched: true, response: { status: 201, headers: { 'Location': …, 'Tus-Resumable': '1.0.0' }, body: undefined } }`
   and the pipeline ends; `StandardResponse` (`types.d.ts:52-65`) allows arbitrary status, a headers map
   (`string | string[]`), and an omitted body. The fetch adapter turns it into a real `Response` via `toFetchResponse`
   (`@orpc/server/dist/adapters/fetch/handler.js:12-20`). The static-file plugin and the OpenAPI-spec plugin example in
   the doc comment on `routingInterceptors` ("openapi spec plugin - to intercept a request and early response",
   `handler.d.ts:44-52`) prove the intended use. Note on SSE: there is **no separate "SSE plugin"** at this version —
   event-iterator responses are native to the codec/transport (grep over `@orpc/server/dist` found no SSE plugin file).
   The closest response-owning precedents that actually exist are the static-file plugin (fallback) and
   `TmpFileUploadHandlerPlugin` (body-owner). So the user's "compare with the SSE plugin" has a corrected referent.
3. **Only for matching method+path** — trivially: the interceptor sees `request.method` and `request.url` before
   deciding to respond or `next()`. This is exactly what `MethodOverrideHandlerPlugin` and `HeadMethodHandlerPlugin` do
   (`@orpc/server/dist/plugins/method-override.js`, `head-method.js`).

One subtlety: `intercept(this.routingInterceptors, …)` means _order of composition_ — `init()` runs per plugin in sorted
order, each typically prepending its interceptor, so the **last plugin in sorted order tends to run outermost**. The
built-in `~tracing` plugin is always appended after user plugins (`handler.js:15,125-201`:
`new CompositeStandardHandlerPlugin([...toArray(options.plugins), new TracingHandlerPlugin()])`), and it prepends too —
meaning `~tracing` is the outermost interceptor and our tus plugin's interceptor would run inside the tracing span.

**Timeout/CSRF bypass note:** `TimeoutHandlerPlugin` (`@orpc/server/dist/plugins/timeout.js`) registers a
**post-routing** `interceptors` entry, and the repo's CSRF check (`packages/server/src/http/orpc-base.ts:141-153`) is
also a post-routing `interceptors` entry. A routing interceptor that _short-circuits_ therefore skips the timeout and
CSRF interceptors; one that calls `next()` with a rewritten request does not (§5, §7).

### 4d. Where plugins can be attached, ordering, dedup

- **Handler level**: `plugins` in handler options, e.g. `new RPCHandler(router, { plugins: [...] })` —
  `RPCHandlerOptions` extends `StandardHandlerOptions` (`@orpc/server/dist/adapters/fetch/rpc-handler.d.ts:7`). This is
  the attach point the repo already uses (`packages/server/src/http/app.ts:29-39`).
- The same options object also takes `interceptors` (post-routing) and `clientInterceptors` (procedure-call level).
- **Client side**: `RPCLink` options have `plugins` (client link plugins) — separate type, used by
  `packages/api/src/client/create-client.ts:39-48`.
- There is **no router-level or context-builder plugin slot** in `implement`/`os` at this version — those take
  middleware, not `StandardHandlerPlugin`. Plugins exist only on handlers (server) and links (client).
- Ordering: `CompositeStandardHandlerPlugin` sorts by `before`/`after` name references (`adapters/standard/plugin.js` +
  `@orpc/shared/dist/plugin.js`), throws on cycles. Unknown names in `before`/`after` are silently ignored (looked up in
  the map, skipped when absent).
- Dedup: none. Two instances with the same `name` both run (the sort maps a name to a list of indices).

### 4e. How the RPC handler reads bodies; unknown method/path; allowed methods; cookies

- Body read: `RPCHandlerCodec.decodeInput` (`adapters/standard/rpc-handler-codec.js:25-33`) — for GET, parses the `data`
  query param; otherwise `await request.resolveBody()` then `serializer.deserialize(body)`. Whether this buffers or
  streams depends on the hint: `@standard-server/fetch/dist/body.js` — `json`/`url-search-params` → `re.text()`
  (buffered); `form-data` → `re.formData()` (buffered by undici); `file` → `re.blob()` (buffered); anything else → the
  raw `ReadableStream`. So **a plain `Blob` input is buffered fully in memory** today; multipart is parsed by undici's
  `formData()` (also in-memory in Node's undici). This is exactly the memory problem the task describes.
- `RPC_DEFAULT_ALLOW_METHODS` (`adapters/standard/rpc-matcher.js:15-20`) is `["POST", "PUT", "PATCH", "DELETE"]`, with
  the doc comment: browsers can't trigger these cross-site without CORS preflight or a form, unlike GET;
  HEAD/OPTIONS/QUERY "have safe semantics that should not invoke a procedure". The repo overrides with a function
  (`packages/server/src/http/orpc-base.ts:75-80`: default methods + GET only for GET-routed procedures).
- Unknown method/path: `RPCMatcher.match` returns `undefined` when the method is not allowed (rpc-matcher.js:54) or no
  tree entry exists (line 70) → codec returns nothing → `{ matched: false }` → in
  `packages/server/src/http/app.ts:97-101` the Hono middleware calls `next()`, eventually 404 from Hono. So a PATCH/HEAD
  to a non-procedure path under `/rpc` **does pass through all routing interceptors first** (they run before matching),
  then falls out as unmatched. A tus routing interceptor therefore sees every POST/PUT/PATCH/DELETE/HEAD/OPTIONS request
  under `/rpc`.
- Client cookies: `FetchLinkTransport`
  (`/Users/Yufan/Developer/Business/syhily/kobato/node_modules/.pnpm/@orpc+client@2.0.0-beta.55/node_modules/@orpc/client/dist/adapters/fetch/transport.js:21-43`)
  builds `init = { body, headers, method, signal }` — **no `credentials` field**, so fetch's default
  `credentials: "same-origin"` applies: cookies go out for same-origin requests only. The repo's `createKobatoClient`
  passes a custom `fetch` option (`packages/api/src/client/create-client.ts:40`) that could override this.

### 4f. Binary serialization in oRPC v2

`RPCSerializer` (`@orpc/client/dist/rpc-serializer.js` in the .pnpm store copy cited above):

```js
serialize(data, options = {}) {
  if (data === void 0 || data instanceof ReadableStream || data instanceof Blob) return data;
  ...
  const useFormDataForBlobs = options.useFormDataForBlobFields
    ?? this.defaultSerializeOptions?.useFormDataForBlobFields ?? true;
  return this.serializePayload(data, useFormDataForBlobs);
}
```

- A top-level `Blob`/`File`/`ReadableStream` input is sent as the **raw binary body** with `content-type: <blob.type>`
  and `content-disposition` carrying the filename (`@standard-server/fetch/dist/body.js:50-59`, headers
  `standard-server: file`).
- An object containing blob fields (e.g. our `{ file: Blob, metadata: … }`) becomes **multipart/form-data**: field
  `data` = JSON envelope `{json, meta, maps}`, blob fields under numeric keys (`rpc-serializer.js:34-50`).
- **No base64 anywhere** — confirming the maintainer's comment in #482.
- Server-side, multipart is parsed with undici `re.formData()` and file bodies with `re.blob()` — both **buffered in
  memory** (§4e); `TmpFileUploadHandlerPlugin` (§4b) is the official fix that streams multipart to disk.

## 5. Synthesis: where tus should live relative to oRPC

_Design judgment, separated from the sourced facts above. Claims about what oRPC allows are cited; anything established
by running code points at the spike in §7._

All three shapes below rest on the same mechanism: a `StandardHandlerPlugin` whose `init()` prepends a
`routingInterceptors` entry (§4c). They differ in **which code enforces policy** (CSRF, session, role, rate limit,
timeout) for tus requests.

### Option A — short-circuit plugin (the plugin _is_ the tus server)

Shape: the routing interceptor matches `POST/PATCH/HEAD/DELETE` under the tus base path and answers each one itself with
a `StandardResponse`, reading the body through `request.resolveBody('octet-stream')` and calling a store directly.
Non-tus requests call `next()` unchanged.

Provably allowed by the installed oRPC (§4c), and the least code of the three. The cost is structural: `next()` is never
called, so nothing after routing runs. `TimeoutHandlerPlugin` and the repo's `kobatoCsrfInterceptor` are post-routing
`interceptors` (`packages/server/src/http/app.ts:32`, `packages/server/src/http/orpc-base.ts:141-153`), and
`requireAuth`/`requireRole` are procedure middlewares (`orpc-base.ts:162-185`). The plugin would have to re-implement
all of them from `context` (`viewer`, `session`, `clientAddress`), and keep them in step as the procedure pipeline
evolves. The same holds for Option C2 below.

### Option B — adapter plugin over typed procedures (recommended; verified in §7)

Shape: the routing interceptor recognises a tus request and **rewrites it into an ordinary oRPC procedure call**, then
rewrites the procedure's response back into tus shape. This is the technique two built-in plugins already use
(`MethodOverrideHandlerPlugin` replaces `method`/`url` before `next()`,
`@orpc/server/dist/plugins/method-override.js:28-44`; `HeadMethodHandlerPlugin` retries HEAD as GET and strips the body,
`plugins/head-method.js:26-56`).

| tus request on the wire | Rewritten to                                                                                           | Procedure result becomes                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `POST {tusBase}`        | `POST {scope}/uploads/create`; body synthesised from `Upload-Length` + `Upload-Metadata`               | `201` + `Location` (relative) + `Tus-Resumable`, no body                       |
| `PATCH {tusBase}/{id}`  | `POST {scope}/uploads/append` with `{ id, offset }`; the raw body stream is handed over on the context | `204` + `Upload-Offset`, no body                                               |
| `HEAD {tusBase}/{id}`   | `POST {scope}/uploads/status` with `{ id }`                                                            | `200` + `Upload-Offset` + `Upload-Length` + `Cache-Control: no-store`, no body |
| `DELETE {tusBase}/{id}` | `DELETE {scope}/uploads/terminate` with `{ id }`                                                       | `204`, no body                                                                 |

Procedure errors keep their status and JSON body and gain `Tus-Resumable`, so a client that can read bodies (our SDK
helper) still gets the localized oRPC error.

Why it works, mechanically (all in the installed `dist`):

- `context` is resolved **before** routing interceptors run and is passed to them
  (`adapters/standard/handler.js:26-27`), so the plugin has the session and can add to the context when calling
  `next()`.
- A routing interceptor may call `next()` with a replaced `request` (`method`, `url`, `resolveBody`); `decodeInput`
  closes over the request the final handler receives (`adapters/standard/rpc-handler-codec.js:25-30`), so a synthesised
  body becomes the procedure input.
- The value returned by `next()` is a plain `StandardHandlerHandleResult`; the interceptor can replace
  `status`/`headers`/`body` before returning it.

This is what makes the three obstacles of "procedures exposed directly at tus routes" disappear: the dynamic `{id}`
segment never reaches the static-path matcher (the interceptor parses it), HEAD never has to match a procedure (it is
rewritten to POST), and header-only `204`/`201` responses are produced by the interceptor instead of the RPC codec.

Trade-offs: every tus verb is a contract procedure with typed input/output and is covered by the existing contract
tests; policy is inherited, not duplicated; the plugin is about 150 lines of pure translation. The costs are one
indirection to understand (`uploads.append` is not meant to be called directly: without the plugin-provided stream it
rejects), and a dependency on the routing-interceptor contract of a **beta** (`2.0.0-beta.55`), which should be pinned
by tests.

### Option C — tus-node-server's `Server` instead of our own verbs

- **C1, Hono mount:** `app.all('/tus/*', (c) => tusServer.handleWeb(c.req.raw))`. One route line, inherits
  tus-node-server's header validation, locking and expiration (§3). Rejected by the constraint "implement it on oRPC":
  it sits outside the `/rpc` pipeline, and session, CSRF cookie handling and the install gate are Hono middlewares keyed
  on `/rpc/*` (`packages/server/src/http/middlewares/install-gate.ts:17-32`), so they would need separate wiring.
- **C2, `handleWeb()` inside the routing interceptor:** stays inside oRPC's plugin model and keeps tus-node-server's
  protocol engine, but it short-circuits like Option A (policy is re-derived through
  `onIncomingRequest`/`onUploadCreate` hooks, §3.4) and adds `@tus/server` with its runtime deps (`@tus/utils`, `debug`,
  `lodash.throttle`, `srvx`, §3) plus a `DataStore` implementation to maintain. What it would buy — concatenation,
  checksum, S3/GCS/Azure stores, Redis lockers — is not needed by the seven upload surfaces in §6.

**Recommendation: Option B, owning the four verbs.** Borrow tus-node-server's semantics, not its code: offset equals the
staged file size (`FileStore.getUpload`, §3.7), bytes received before an interrupted PATCH survive, headers are
validated before the body is read (§1.1, §3.2), one in-process lock per upload id (§3.5), an expiration sweep (§3.7).
Revisit C2 if parallel uploads, S3-direct multipart or multi-instance locking ever become requirements.

### Cross-cutting checklist, with the repo facts that settle each item

| Concern            | Verified fact                                                                                                                                                                                                                                                                                                                    | Consequence for the design                                                                                      |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| CSRF on PATCH/HEAD | With Option B the rewritten request passes `kobatoCsrfInterceptor` (`orpc-base.ts:141-153`); tus-js-client sends `headers` on every request (§2.1)                                                                                                                                                                               | Put `X-CSRF-Token` in tus `headers`; refresh through `onBeforeRequest`                                          |
| Cookie auth        | tus-js-client's browser stack is XHR; same-origin requests always carry cookies (§2.2)                                                                                                                                                                                                                                           | Nothing to do for the admin app; cross-origin SDK deployments need `onBeforeRequest` + `withCredentials`        |
| Body limits        | `dynamicBodyLimit` applies to every path of the API app and, when `Content-Length` is present, only compares it with `limits.maxRequestBodySize` (`packages/server/src/http/middlewares/dynamic-body-limit.ts:40-46`); default 10 MiB (`app.ts:41`), admin range 1 KiB–100 MiB (`apps/kobato/src/ui/settings/LimitsForm.tsx:16`) | Keep tus PATCH under the same limit and derive the client chunk size from the same setting; no exemption needed |
| Timeouts           | Hono `requestTimeout` skips `/rpc/*` (`middlewares/request-timeout.ts:10`); `TimeoutHandlerPlugin` aborts the procedure `signal` per `requestTimeoutMs` meta (`app.ts:36`, `orpc-base.ts:60-62`)                                                                                                                                 | Give `uploads.append` a generous `requestTimeoutMs` and honour `signal` while piping                            |
| Install gate       | Only exact procedure paths flagged `installGateExempt` pass before install (`request/install-gate-rpc-path.ts`, `middlewares/install-gate.ts:25-50`)                                                                                                                                                                             | The tus URLs for setup restore need an explicit exemption; the real guards stay on the procedures               |
| Methods            | `isAllowedKobatoRpcMethod` allows `POST/PUT/PATCH/DELETE` plus GET for GET-routed procedures; HEAD never matches (`orpc-base.ts:75-80`)                                                                                                                                                                                          | The plugin rewrites HEAD to POST; DELETE can stay DELETE                                                        |
| CORS               | `allowMethods` lacks HEAD and `allowHeaders` lists only four headers, used only when `security.cors.enabled` (`middlewares/cors.ts:16-17`)                                                                                                                                                                                       | Add tus request headers to `allowHeaders`, tus response headers to expose headers, when CORS is enabled         |
| Split deployments  | `packages/sdk/src/forward.ts:99-139` forwards `/rpc/*` with method and headers intact (hop-by-hop and `content-length` stripped, body streamed); upstream timeout comes from `requestTimeoutMsForUrl`, 30 s for paths without a meta override (`packages/api/src/client/request-timeout.ts:4-21`)                                | Add the tus base paths to the timeout overrides                                                                 |
| Storage            | The S3 backend only issues `PutObjectCommand` (`packages/server/src/infra/storage/backends/s3.ts:132-149`); every upload consumer already needs a local `Buffer` or stream                                                                                                                                                       | Stage tus bytes on the local data disk, then feed the existing pipelines; no S3 multipart needed                |
| Multi-instance     | kobato is a single Node process (SQLite + local data dir); the split front forwards to one backend                                                                                                                                                                                                                               | An in-process lock is sufficient                                                                                |
| Reverse proxies    | Not in this repo; users may put nginx/Caddy in front                                                                                                                                                                                                                                                                             | Document: request buffering off for PATCH, body cap ≥ chunk size, HEAD passes through                           |

## 6. Repository baseline (what is being replaced)

### 6.1 Upload surfaces today

`@orpc/node` is neither installed nor used. Uploads are ordinary procedures whose input carries a whole `Blob`
(`fileSchema`, `packages/api/src/contracts/primitives.ts:88-92`), implemented through `implementAuthor`/`implementAdmin`
and served by `RPCHandler` (`packages/server/src/http/app.ts:29-39`).

| Procedure                    | Canonical RPC path                | Limit (contract constant)                                           | Server consumption                                                                                                  |
| ---------------------------- | --------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `admin.images.upload`        | `/rpc/admin/images/upload`        | `settings.upload.maxBytes` (default body limit 10 MiB)              | `arrayBuffer()` (`controllers/admin/images.controller.ts:61`) → sharp (`domains/images/services/upload.ts:111-146`) |
| `admin.fonts.upload`         | `/rpc/admin/fonts/package/upload` | `FONT_MAX_BYTES` 60 MiB (`contracts/admin/fonts.ts:4`)              | `arrayBuffer()` → sha256 → slicer (`domains/fonts/services/upload.ts:69-104`)                                       |
| `admin.fonts.uploadCanvas`   | `/rpc/admin/fonts/upload`         | `CANVAS_FONT_MAX_BYTES` 60 MiB (`contracts/admin/fonts.ts:5`)       | `arrayBuffer()` → `writeFile` (`domains/fonts/services/canvas-upload.ts:19`)                                        |
| `admin.branding.upload`      | `/rpc/admin/branding/upload`      | `BRANDING_UPLOAD_MAX_BYTES` 2 MiB (`contracts/admin/branding.ts:5`) | `arrayBuffer()` (`controllers/admin/branding.controller.ts:33`)                                                     |
| `admin.geoip.upload`         | `/rpc/admin/maxmind/upload`       | `MAXMIND_MAX_BYTES` 100 MiB (`contracts/admin/geoip.ts:4`)          | `arrayBuffer()` → validate → rename (`domains/analytics/geoip/upload.ts:13-28`)                                     |
| `admin.backup.uploadRestore` | `/rpc/admin/backup/uploadRestore` | `BACKUP_FILE_MAX_BYTES` 500 MiB (`contracts/account/setup.ts:5`)    | `file.stream()` into the restore stager (`domains/backup/upload-restore.ts:45-57`)                                  |
| `account.setup.restore`      | `/rpc/account/setup/restore`      | `BACKUP_FILE_MAX_BYTES` 500 MiB                                     | same as above, with a setup-token guard (`controllers/account/setup.controller.ts:119-168`)                         |

Client callers (8), all under `apps/kobato/src/ui`: `editor/page-editor-upload.ts:19`,
`design/components/image-edit/UploadImageDialog.tsx:152`, `fonts/FontUploadButton.tsx:43`, `settings/FontsForm.tsx:26`,
`branding/BrandingView.tsx:66`, `settings/AnalyticsForm.tsx:46`, `auth/AdminInstallForm.tsx:36`, and the backup restore
flow, which bypasses `RPCLink` and posts the serialized multipart body through a raw `XMLHttpRequest` for progress
(`settings/backup/use-backup-restore.ts:24-68`). Five of them go through `useFileUpload`
(`apps/kobato/src/ui/design/lib/use-file-upload.ts:52-108`); the editor uploader, the image-edit dialog and the backup
flow call the procedure directly.

There is no resumability anywhere: a failed request restarts from byte 0, and the only retry is the user's.

### 6.2 Measured server memory for today's path

Method: the installed `@orpc/server@2.0.0-beta.55` `RPCHandler` was driven directly with a streaming
`multipart/form-data` request built by `RPCSerializer` for an input of `{ file }`, from a disk-backed `Blob`, in a fresh
Node v26.14.0 process per size. "Handler entry" is RSS when the procedure handler starts (oRPC has parsed the multipart,
§4e); "after consume" adds the handler's own copy (`arrayBuffer()` or `stream()`). The full Hono stack can only add
buffering on top (`fixedBodyLimit` buffers bodies without `Content-Length`, `middlewares/fixed-body-limit.ts:37-55`).

| File    | Handler entry    | After `arrayBuffer()` | After `stream()` |
| ------- | ---------------- | --------------------- | ---------------- |
| 32 MiB  | +125 MiB (3.9x)  | +189 MiB (5.9x)       | —                |
| 128 MiB | +421 MiB (3.3x)  | +677 MiB (5.3x)       | +563 MiB (4.4x)  |
| 320 MiB | +1022 MiB (3.2x) | +1662 MiB (5.2x)      | +1334 MiB (4.2x) |

Extrapolated linearly, a 500 MiB backup costs about 1.6 GiB of RSS when the handler starts and about 2.1 GiB while it is
staged. `arrayBuffers` is already 2x the file at handler entry (384 MiB for a 128 MiB file), so the multipart parse
alone holds two copies.

This closes the "undici buffering not verified" item: it is measured, not inferred.

## 7. Feasibility spike

A throwaway spike was run on 2026-12-08 (kept outside the source tree and deleted afterwards; the plugin at the heart of
it is reproduced below). It is the evidence for Option B.

Setup:

- Server: the installed `@orpc/server@2.0.0-beta.55`, `hono@5.0.0` and `@hono/node-server@2.1.11`, mounted the same way
  as `packages/server/src/http/app.ts:82-114` (`handler.handle(c.req.raw, { prefix: '/rpc', context })`,
  `context.responseHeaders` merged into the response), listening on a random port.
- Router: plain procedures `ping` and `uploads.{create,append,status,terminate}`; `create` guarded by an auth middleware
  (`.use(requireAuth)`), `append` streams the body into a staging file and returns the new offset; a CSRF interceptor
  modelled on `kobatoCsrfInterceptor`; `TimeoutHandlerPlugin`;
  `errorStatuses: { ...COMMON_ERROR_STATUSES, LOCKED: 423 }`.
- Client: the real `tus-js-client@4.3.1` (Node build, same `lib/upload.js` as the browser build) in a child process, 4
  MiB chunks, `retryDelays: [0, 200, 500]`, metadata `{ kind, filename, note }`.

Results, 20/20 checks passed at 48 MiB and again at 320 MiB:

| Area                                   | Result                                                                                                                                                                                                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unrelated procedure next to the plugin | `POST /rpc/ping` → 200                                                                                                                                                                                                                                                          |
| Policy inheritance                     | creation without CSRF → 403 from the interceptor (JSON error body kept, `Tus-Resumable` added); unauthenticated → 401 from the procedure middleware                                                                                                                             |
| Full upload                            | `POST /rpc/tus` → 201 with a relative `Location`, then 12 × `PATCH` → 204; staged file SHA-256 equals the source; `Upload-Metadata` reached the typed procedure                                                                                                                 |
| Pause/resume                           | `abort()` after two chunks, then `start()`: `HEAD` → 200, PATCH resumes from the server offset, bytes identical                                                                                                                                                                 |
| Reload resume                          | new `Upload` instance + `findPreviousUploads()` + `resumeFromPreviousUpload()`: `HEAD` then remaining PATCHes, bytes identical                                                                                                                                                  |
| Data-only mode                         | upload created by a plain oRPC call, then `new Upload(file, { uploadUrl })`: `HEAD` + PATCHes, bytes identical                                                                                                                                                                  |
| Edge cases                             | wrong `Upload-Offset` → 409; PATCH → 204 + new `Upload-Offset` + empty body; PATCH beyond `Upload-Length` → 413 with offset unchanged; `HEAD` → 200 with both headers and no body; unsupported `Tus-Resumable` → 412; `DELETE` → 204 then `HEAD` → 404 and staging file removed |
| Server memory                          | in-handler RSS peak +23.4 MiB for the 48 MiB upload, +19.8 MiB for 320 MiB (resumed runs: +15.1 and +13.2 MiB), against +1022/+1662 MiB for today's path at 320 MiB                                                                                                             |

The routing interceptor that ran (helpers `header`, `decodeMetadata`, `output`, `tusError` and `preconditionFailed`
omitted; `output` reads the serialized `{ json }` body before the fetch adapter stringifies it):

```js
class TusUploadHandlerPlugin {
  name = '~tus-upload'
  init(options) {
    return { ...options, routingInterceptors: [this.routing, ...(options.routingInterceptors ?? [])] }
  }

  routing = async ({ next, ...rest }) => {
    const { request } = rest
    const pathname = new URL(request.url, 'http://tus.local').pathname
    const base = this.basePath
    const target = this.procedures

    if (request.method === 'POST' && pathname === base) {
      if (header(request, 'tus-resumable') !== TUS_VERSION) return preconditionFailed()
      const metadata = decodeMetadata(header(request, 'upload-metadata'))
      const length = Number(header(request, 'upload-length'))
      const result = await next({
        ...rest,
        request: {
          ...request,
          url: target.create,
          resolveBody: async () => ({ json: { kind: metadata.kind, fileName: metadata.filename, length, metadata } }),
        },
      })
      if (!result.matched) return result
      if (result.response.status >= 400) return tusError(result)
      return {
        matched: true,
        response: {
          status: 201,
          headers: { location: `${base}/${output(result).id}`, 'tus-resumable': TUS_VERSION },
          body: undefined,
        },
      }
    }

    if (!pathname.startsWith(`${base}/`)) return next()
    const id = decodeURIComponent(pathname.slice(base.length + 1))
    if (header(request, 'tus-resumable') !== TUS_VERSION) return preconditionFailed()

    if (request.method === 'PATCH') {
      const offset = Number(header(request, 'upload-offset'))
      const stream = await request.resolveBody('octet-stream') // the untouched web ReadableStream
      const result = await next({
        ...rest,
        context: { ...rest.context, [tusBody]: stream },
        request: {
          ...request,
          method: 'POST',
          url: target.append,
          resolveBody: async () => ({ json: { id, offset } }),
        },
      })
      if (!result.matched) return result
      if (result.response.status >= 400) return tusError(result)
      return {
        matched: true,
        response: {
          status: 204,
          headers: { 'upload-offset': String(output(result).offset), 'tus-resumable': TUS_VERSION },
          body: undefined,
        },
      }
    }

    if (request.method === 'HEAD') {
      const result = await next({
        ...rest,
        request: { ...request, method: 'POST', url: target.status, resolveBody: async () => ({ json: { id } }) },
      })
      if (!result.matched) return result
      if (result.response.status >= 400) return tusError(result)
      const { offset, length } = output(result)
      return {
        matched: true,
        response: {
          status: 200,
          headers: {
            'upload-offset': String(offset),
            'upload-length': String(length),
            'cache-control': 'no-store',
            'tus-resumable': TUS_VERSION,
          },
          body: undefined,
        },
      }
    }

    if (request.method === 'DELETE') {
      const result = await next({
        ...rest,
        request: { ...request, url: target.terminate, resolveBody: async () => ({ json: { id } }) },
      })
      if (!result.matched) return result
      if (result.response.status >= 400) return tusError(result)
      return { matched: true, response: { status: 204, headers: { 'tus-resumable': TUS_VERSION }, body: undefined } }
    }

    return next()
  }
}
```

The `append` procedure streamed with
`pipeline(Readable.fromWeb(body.pipeThrough(limiter)), createWriteStream(path, { flags: 'a' }), { signal })` and, on any
failure, reset the offset to `statSync(path).size`, which is what makes an aborted PATCH resumable (§1.1 "store as much
as possible").

Not covered by the spike: the browser build of tus-js-client (XHR stack and localStorage URL storage), the repo's real
middlewares (only modelled), and concurrency.

## 8. Proposed design

### 8.1 Goals and how the design meets them

The owner's reasons for adopting tus are: resumable uploads, visible progress through one UI component, streaming with
bounded memory, and controllable upload size. What serves each one:

| Goal                            | What provides it                                                                                                                                                                                                                                                                                                                                   | Evidence                                                                                |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Resumable                       | The server keeps every acknowledged byte (offset = staged file size). tus-js-client retries failed requests, re-syncs with HEAD and continues from the server offset; pause is `abort()`, resume is `start()`, cancel is `abort(true)`. A reload resumes through fingerprint + localStorage. The sidecar makes an upload survive a server restart. | Interrupt/resume and reload resume verified (§7); restart recovery is designed, not run |
| Visible progress, one component | `onProgress` reports absolute bytes. One headless state model (§8.6) feeds one component family in the admin design system and the editor's existing `ProgressBar`.                                                                                                                                                                                | Designed; the host uploader contract still needs a `progress` field                     |
| Streaming, bounded memory       | PATCH bodies stream to disk through `request.resolveBody('octet-stream')`; completion handlers read the staged file by path or stream.                                                                                                                                                                                                             | Transfer leg measured (§6.2, §7); completion leg is four small handler changes          |
| Controllable size               | The per-kind maximum is checked at creation from `Upload-Length`, before any byte is sent. Each request is bounded by the existing `limits.maxRequestBodySize`. PATCH beyond the declared length is rejected. Staging is capped per owner and swept by TTL.                                                                                        | Creation check designed; the 413 is verified (§7)                                       |

**Resumable, the edge cases the wrapper owns.** The protocol covers network failures; these four cases need explicit
handling in the SDK wrapper (§8.5):

- **Session expires mid-upload.** tus-js-client does not retry a 401, and when its HEAD gets a 4xx it drops the stored
  URL and creates a new upload if an `endpoint` is set (§2.4). The wrapper should keep the upload URL itself, stop on
  401 and call `start()` after sign-in, so the offset is not lost.
- **Upload expired server-side.** After the TTL the HEAD returns 404 and tus-js-client restarts from byte 0 on its own
  (§2.4). Show that as a state, not as a silent reset.
- **Retries exhausted or browser offline.** `onError` is final for tus-js-client, but the bytes are still on the server:
  a "Resume" action calling `start()` continues from the offset, and an `online` listener can trigger it.
- **Processing fails after a complete upload.** tus does not cover this. For backup restore the staged archive can be
  parked with the existing token mechanism (`packages/server/src/domains/backup/pending-uploads.ts`), so a retry with a
  password does not upload again.

**Progress, where the numbers come from.**

- `onProgress(bytesSent, bytesTotal)` already includes the chunk start (tus-js-client `lib/upload.js:795-799`), so the
  percent is `bytesSent / bytesTotal` with no bookkeeping.
- XHR reports bytes handed to the network, so the last chunk can read 100% before the server acknowledges it. Cap the
  bar at 99% until the final 204, as the backup XHR already does
  (`apps/kobato/src/ui/settings/backup/use-backup-restore.ts:39-41`).
- Retries are visible through `onShouldRetry` and `onAfterResponse`; the delay is `retryDelays[retryAttempt]`, which
  gives a countdown.
- Server-side processing after the last PATCH is a separate phase. Backup restore already reports its stages and percent
  through `restoreProgress` (`apps/kobato/src/ui/settings/backup/RestoreProgressPanel.tsx`); the other kinds finish
  quickly and show an indeterminate state.

**Streaming, the completion leg.** Moving bytes is fixed by tus. The handlers that consume the file decide whether a
copy is still made:

| Kind           | Today                                                 | With a staged file                                                        |
| -------------- | ----------------------------------------------------- | ------------------------------------------------------------------------- |
| backup restore | `file.stream()`                                       | a `File` from `fs.openAsBlob(stagedPath)`, streamed lazily; no copy       |
| maxmind        | `arrayBuffer()`, then `writeFile` (100 MiB in memory) | `Reader.open(stagedPath)` to validate, then `rename` into place; no copy  |
| canvas font    | `arrayBuffer()`, then `writeFile`                     | `copyFile` or `rename`; no copy                                           |
| image          | `arrayBuffer()`, then sharp                           | unchanged; bounded by `settings.upload.maxBytes`                          |
| font package   | `arrayBuffer()`, then sha256 and the slicer           | unchanged; one copy of at most 60 MiB, where today three are held at once |

**Size, four layers.**

1. **Per kind, at creation.** `Upload-Length` is checked against the existing limit before any byte is transferred, with
   the existing localized error. Today the kind-specific limits are checked after the whole request has been parsed
   (`packages/server/src/domains/fonts/services/upload.ts:79`,
   `packages/server/src/http/controllers/admin/images.controller.ts:52`); only the generic body limit can answer early,
   and only when the request carries `Content-Length`.
2. **Per request.** The chunk size is derived from `limits.maxRequestBodySize` and the existing `dynamicBodyLimit`
   enforces it, so per-request memory and proxy exposure follow a setting the admin already has.
3. **Per upload.** PATCH beyond the declared length is rejected and the offset stays unchanged.
4. **On disk.** A per-owner cap on incomplete uploads and a TTL sweep bound the staging area.

Only the image limit is a setting today; the others are contract constants (`FONT_MAX_BYTES`,
`BRANDING_UPLOAD_MAX_BYTES`, `MAXMIND_MAX_BYTES`, `BACKUP_FILE_MAX_BYTES`). Making them settings is a product decision
(§8.10), not something tus requires: the `create` procedure can return the effective limit so the UI shows it either
way.

### 8.2 Wire layout

Two tus base paths, one per router scope, so that the install gate can exempt exactly the setup scope:

```
browser (tus-js-client)                 plugin rewrites to                         procedure
POST   /rpc/tus/admin            ─────▶ /rpc/admin/uploads/create           ◀── admin.uploads.*
PATCH  /rpc/tus/admin/{id}       ─────▶ /rpc/admin/uploads/append
HEAD   /rpc/tus/admin/{id}       ─────▶ /rpc/admin/uploads/status
DELETE /rpc/tus/admin/{id}       ─────▶ /rpc/admin/uploads/terminate
POST   /rpc/tus/account/setup    ─────▶ /rpc/account/setup/uploads/create    ◀── account.setup.uploads.*
…      /rpc/tus/account/setup/{id}

then, as a normal typed oRPC call:
POST   /rpc/admin/images/upload  { uploadId, metadata }     (today's procedure, input changed)
```

tus only moves bytes. Business validation, processing, audit and the typed result stay in the procedures that exist
today, called with `{ uploadId }` once the last PATCH returns. This keeps the final response spec-pure (204, no body)
instead of relying on `onUploadFinish`-style body overrides (§3.4), and it keeps the localized-error UX: creation and
completion are ordinary oRPC calls whose errors decode with `decodeKobatoRpcResponse`.

### 8.3 `packages/api` (wire vocabulary + contracts)

- Constants and pure helpers: `TUS_VERSION`, tus header names, the two base paths, `encodeUploadMetadata` /
  `decodeUploadMetadata` (spec format, §1.2), and an `UploadKind` enum for the six admin kinds plus the setup kind.
- New contracts `admin.uploads` and `account.setup.uploads` with `create`, `append`, `status`, `terminate`. `create`
  input: `{ kind, length, fileName, contentType, metadata }` derived from tus headers; it validates `length` against the
  existing per-kind constant and throws the existing localized error (`backup.error.uploadTooLarge` etc.), so an
  oversized file is rejected before any byte is transferred. `append` carries `requestTimeoutMs` in its meta.
- Changed inputs on the seven procedures: `{ file, … }` → `{ uploadId, … }`. Either as a hard cut or as a union with
  `{ file }` for one release (§8.10).
- tus metadata is a flat `Record<string, string>` (spec: base64 values). Carry structured fields as separate keys
  (`imageKind`, `slug`, `host`, `note`, `familyName`, `slot`) and let the `create` zod schema validate them per kind;
  the spike passed `note` through unchanged.

### 8.4 `packages/server`

- **Plugin** `TusUploadHandlerPlugin` (`http/plugins/`): the interceptor in §7, plus the protocol details the spike
  skipped: `OPTIONS` → 204 with `Tus-Version`, `Tus-Extension: creation,termination,expiration`, `Tus-Max-Size`; `415`
  for a PATCH without `application/offset+octet-stream`; strict `Upload-Metadata` parsing (400); `412` with a
  `Tus-Version` header; optional `X-HTTP-Method-Override`; cancelling the request body when rejecting before reading it.
  Attached in `http/app.ts:33-38` next to the existing plugins.
- **Store** (`infra/uploads/` or `domains/uploads/`): data file `data/uploads/tus/{id}` and a JSON sidecar `{id}.json`
  (`scope`, `kind`, `ownerKey`, `length`, `fileName`, `contentType`, `metadata`, `createdAt`). Offset is always the data
  file size (§3.7), so an interrupted PATCH or a process restart leaves a consistent state. Append with
  `flags: 'r+', start: offset` behind a per-id in-process lock; a second concurrent PATCH gets a `LOCKED` error mapped
  to `423` through the handler's `errorStatuses` (not in the spec, §1.9, but tus-js-client retries it, §2.4). The
  `append`/`status`/`terminate` procedures check `scope` and `ownerKey` (viewer id, or the anonymous session for the
  setup scope).
- **Procedures** (`http/controllers/admin/uploads.controller.ts` and the setup twin): implemented with
  `implementAdmin`/`implementAuthor`-style chains so role, CSRF and rate limits come from the same code as every other
  procedure. The setup chain reuses the existing guards (`controllers/account/setup.controller.ts:119-132`:
  not-installed state, verified setup token, `rateLimitByIp`).
- **Completion**: the seven existing handlers take an upload handle instead of `input.file`. A `File` built from
  `fs.openAsBlob(stagedPath)` satisfies the current signatures (`stageUploadedBackup(file: File)`,
  `uploadCanvasFont(file: File)`, …). MaxMind and canvas fonts take the staged path directly (validate on the path, then
  `rename` or `copyFile`) instead of buffering, per the table in §8.1. The handle is removed when the procedure succeeds
  or rejects, except when backup restore parks it for a password retry (§8.1).
- **Housekeeping**: a registered job (pattern: `domains/backup/pending-uploads.ts:124-130`) deletes incomplete uploads
  older than a TTL (the tus FAQ suggests about a week, §1.8), and `create` enforces a per-owner cap on incomplete
  uploads.
- **Config touches**: install gate exemption for `/rpc/tus/account/setup` and `/rpc/tus/account/setup/*`
  (`middlewares/install-gate.ts`); timeout overrides for both base paths (`packages/api/src/client/request-timeout.ts`,
  used by the split front); CORS header lists (`middlewares/cors.ts`).

### 8.5 `packages/sdk` (browser-only composition)

A small wrapper, e.g. `uploadResumable(file, { scope, metadata, complete })`, that emits the state model of §8.6 and
owns:

- tus options: `endpoint` (`/rpc/tus/${scope}`), `chunkSize` derived from `limits.maxRequestBodySize` (for example
  `clamp(limit * 0.75, 1 MiB, 32 MiB)`), `retryDelays` (default `[0, 1000, 3000, 5000]`), `storeFingerprintForResuming`
  with `removeFingerprintOnSuccess`, and `headers: { 'X-CSRF-Token' }` re-read in `onBeforeRequest` from the module
  store that `packages/sdk/src/browser/client.ts:3-17` already keeps.
- progress and cancellation: `onProgress` reports absolute bytes (the client adds the chunk start,
  `lib/upload.js:795-799`), so the percent is `bytesSent / bytesTotal`, capped at 99% until the last chunk is
  acknowledged (§8.1); `abort()` is exposed for a cancel button, and `start()` resumes.
- the resumability edge cases listed in §8.1: stop on 401 and keep the upload URL for a later `start()`, report an
  expired upload as a state, resume when the browser comes back online.
- error mapping: a `DetailedError` carries the HTTP response; its body is the oRPC JSON error, decoded with
  `decodeKobatoRpcResponse` so `toastApiError` keeps working unchanged.
- Dependency: `tus-js-client@^4.3.1` (MIT). The prebuilt browser bundle is 86.8 KB raw / 22.2 KB gzip; the ESM entry
  should be smaller after tree-shaking but must be measured against the admin bundle and must satisfy
  `apps/kobato/tests/arch/client-bundle.test.ts`.

### 8.6 Upload state model and unified UI

Upload state is ad hoc today. `useFileUpload` exposes a single `pending` boolean
(`apps/kobato/src/ui/design/lib/use-file-upload.ts:52-108`), the backup dialog has its own five-step panel, and the
editor's cards can draw a percentage but kobato's host uploader returns only `upload`, so their bar stays indeterminate.
The design puts one state model behind all of them.

**State model** (headless, in `packages/sdk`, the single source for every surface):

```ts
type UploadPhase = 'preparing' | 'uploading' | 'retrying' | 'paused' | 'processing' | 'success' | 'error' | 'cancelled'

interface UploadState {
  phase: UploadPhase
  fileName: string
  totalBytes: number
  sentBytes: number // the server offset plus the bytes of the chunk in flight
  attempt: number // 0 until the first retry
  retryAt?: number // epoch milliseconds while retrying
  bytesPerSecond?: number // moving average, while uploading
  processing?: { stage?: string; percent?: number | null }
  error?: { message: string; status?: number; resumable: boolean }
}
```

A controller created per file wraps tus-js-client and exposes `start(file)`, `pause()`, `resume()`, `cancel()` and
`retry()`, plus `subscribe(listener)`. React reads it with `useSyncExternalStore`, and the editor's host hook reads the
same store.

**Phase mapping:**

| tus-js-client event                    | Phase                                                 |
| -------------------------------------- | ----------------------------------------------------- |
| creation POST sent                     | `preparing`                                           |
| first PATCH, `onProgress`              | `uploading`, with `sentBytes` and speed               |
| `onShouldRetry` returns true           | `retrying`, with `attempt` and `retryAt`              |
| `abort()` / `abort(true)`              | `paused` / `cancelled`                                |
| `onSuccess`                            | `processing`, until the completion procedure resolves |
| completion resolved / rejected         | `success` / `error`                                   |
| non-retryable error, retries exhausted | `error`, `resumable` unless the upload is gone        |

**Component.** One component family in the admin design system
(`apps/kobato/src/ui/design/components/upload-status.tsx`) in three densities:

- an inline row for settings forms (fonts, branding, MaxMind);
- a dialog body (image upload, install restore);
- a step panel for backup restore, replacing `RestoreProgressPanel`'s own state with `processing.stage` fed by
  `restoreProgress`.

It shows the file name and size, the phase label, a percent bar (indeterminate while processing without a percent),
speed and remaining time while uploading, a retry countdown, and the actions that apply to the current phase.

**Strings.** A generic upload vocabulary (phase labels, action labels) goes next to the existing backup strings in
`packages/api/src/floor/i18n/messages/ui/`. Failure messages keep coming from the oRPC error descriptors, so they stay
localized per kind.

**Editor.** inkling draws `progress` and `isLoading` whenever the host provides them
(`packages/inkling/src/components/ui/cards/ImageCard.tsx:62-85`,
`packages/inkling/src/components/ui/cards/FileCard.tsx:119-122`, `packages/inkling/src/components/ui/UploadChrome.tsx`,
`packages/inkling/src/components/ui/cards/card-ui-types.ts:11`), and the demo host does
(`apps/inkling-demo/src/hooks/use-file-upload.ts:79-84`). The contract does not list `progress`
(`packages/document/src/types/host-integration-config.ts:39-55`). Add `progress?: number` there and back it in
`pageEditorFileUploader` (`apps/kobato/src/ui/editor/page-editor-upload.ts`) from the same controller. An optional field
is not a breaking change for other hosts.

### 8.7 `apps/kobato`

- `useFileUpload` (`ui/design/lib/use-file-upload.ts`) gains progress and cancel by delegating to the SDK wrapper; its
  five callers change only their `submit`.
- Backup restore replaces the XHR in `use-backup-restore.ts` with the wrapper and keeps its progress polling;
  `pageEditorFileUploader` (`ui/editor/page-editor-upload.ts`) does the same.
- `AdminInstallForm` passes the password to the completion call instead of the upload.
- The `UploadStatus` component (§8.6) replaces the per-surface spinners: an inline row in the settings forms, a dialog
  body for image upload and install restore, and the step panel in the backup dialog.
- `pageEditorFileUploader` reports `progress` and `isLoading` through the host contract so inkling's bars become
  determinate.

### 8.8 Tests

- Plugin unit tests: each verb rewrite, 412/415/400/409/423/413 mapping, error bodies kept.
- Store tests: offset after an aborted append, lock contention, TTL sweep, restart recovery from the sidecar.
- Controller integration tests through `app.request`, following
  `packages/server/tests/it/server/http/rpc-canonical-paths.test.ts`: unauthenticated, wrong owner, CSRF missing,
  oversized `Upload-Length`.
- SDK wrapper tests with tus-js-client's injectable `httpStack` (§2.2), in jsdom.
- State-model tests: phase transitions on tus events (retry, pause, resume, 401, expired upload), the 99% cap and the
  speed estimate; snapshot tests for the `UploadStatus` densities, following `apps/kobato/tests/snaps/ui/`.
- A real-client end-to-end test in the spirit of §7 (Node build of tus-js-client against the Hono app) to pin the oRPC
  beta internals the plugin relies on.
- Update the 29 files that reference the seven procedures, among them `tools/pack/src/trace/smoke.ts:453,1083`,
  `apps/kobato/tests/arch/api-resource-surface.test.ts` and `public-api-contract.test.ts`, and add the tus paths to the
  canonical-path pins.

### 8.9 Order of work

1. `packages/api`: constants, metadata codec, `uploads` contracts, input change on the seven procedures (union first if
   a transition is wanted).
2. `packages/server`: store + sweep job, plugin, controllers, wiring, install-gate/CORS/timeout touches.
3. `packages/sdk`: the wrapper and its tests.
4. `apps/kobato`: call sites and UI progress.
5. Tooling and arch tests; then, if a transition was used, drop `{ file }`.

Steps 1–2 are useful on their own: the SDK's suite and smoke tooling could talk tus with a tiny client before the admin
UI moves.

### 8.10 Decisions for the owner

1. **Hard cut or transition** for `{ file }` → `{ uploadId }`. The SDK is private and all consumers are in this
   monorepo, but a stale admin tab open across a deploy would still post multipart.
2. **Chunk size policy**: tied to `limits.maxRequestBodySize` (default 10 MiB, so about 63 PATCHes for a 500 MiB backup;
   nothing new to configure) or tus exempted from that limit with larger chunks (fewer round trips, a second limit to
   explain).
3. **`tus-node-server` as a dependency** for the protocol engine (Option C2). Recommended: no.
4. **Reload resume** (`storeFingerprintForResuming`): on by default in tus-js-client; it writes upload URLs to
   `localStorage` keyed by a file fingerprint. Recommended: on, with `removeFingerprintOnSuccess`.
5. **Per-kind size limits**: keep them as contract constants with only the image limit in settings (recommended: they
   are tied to processing constraints such as the font slicer), or make all of them settings.
6. **Retry policy**: tus-js-client's default of four retries, or a longer schedule. Either way the error state keeps a
   Resume action, because the bytes are already on the server.

## 9. Not verified / open items

- **Browser behaviour of tus-js-client** was not exercised: the spike used the Node build. The browser build differs
  only in `httpStack` (XHR) and URL storage (localStorage) and shares `lib/upload.js`, but cookies, CORS and progress
  events in a real browser were not run.
- **Bundle cost** of adding `tus-js-client` to the admin app was not measured (only the prebuilt bundle size above).
- **Real middlewares**: the spike modelled the CSRF interceptor and auth middleware; the repo's `dynamicBodyLimit`,
  `requestContext`, install gate and split forwarding were read, not run against tus requests.
- **Concurrency** (two PATCHes on one upload) was not driven; the lock design follows §3.5.
- **Reverse proxies** in front of kobato are outside the repo; PATCH buffering and timeouts there are a deployment
  concern.
- **tus-js-client v5 drift**: master is `5.0.0-pre3`; all client facts are from `v4.3.1`.
- **oRPC drift**: the orpc GitHub repo has no tags, so version-specific claims rest on the npm tarball of
  `@orpc/node@2.0.0-beta.55` and the installed `dist` of beta.55. The plugin depends on routing-interceptor internals of
  a beta and should be pinned by an end-to-end test.
- **423 Locked**: not in the tus spec and never emitted by tus-node-server; only tus-js-client's handling (retry) and
  tusd's convention were confirmed.
- **CORS in the spec**: the spec page has no CORS section; §1.10 is assembled from tus-node-server source and
  tus-js-client docs.
