# Packages umbrella conventions

`packages/` holds every product package (`packages/<name>` ↔ `@kobato/<name>`). It is an UMBRELLA directory — not a
package itself, with no manifest and no test tree of its own (the packages' projects live in `tools/test/src/projects/`;
cross-package contract pins in `apps/kobato/tests/arch`).

The PUBLIC packages — the ones an external user imports and that will be published (ADR-0012 §1):

- `api` — `@kobato/api`: the contract the server implements — the oRPC procedure metadata, the React-free client
  transport, and the built-in frontend's browser assembly (`packages/api/AGENTS.md`).
- `sdk` — `@kobato/sdk`: the sdk for an application standing in front of a kobato backend — forwarding of `/rpc`,
  `/admin`, and `/editor`, the two inbound protocol relays (RUM intake, Webmention receive), the trusted-proxy visitor
  address, and the scheme fix, taking its facts as options and never an environment variable (`packages/sdk/AGENTS.md`).

kobato's own packages — private, never published:

- `base` — `@kobato/base`, the dependency floor: eight isomorphic React-free directories that every module of every
  project may import, with `@kobato/api` as its one kobato dependency and the direction between the directories pinned
  at directory level (`packages/base/AGENTS.md`).
- `server`, `db`, `fonts` — the backend: the Hono app with the boot sequence and every domain, the database layer, and
  the Rust font-slicing addon the product reaches only through `nativeRequire` with a specifier string, never an import.
  These are mounted only by `apps/kobato`, its tests, and the tools.
- `ui`, `inkling` — the admin front-end's packages: the design system, the document shell, the wire features, the
  comment surface, and the workspace's cross-domain reuse modules (the `list` / `filter-bar` / `image-edit` / `form`
  families and their hooks), and the Lexical editor with a React-free `/headless/` document model — kobato's own code,
  never a compatibility surface for external front-ends.

## Direction rules

Two rules carry the root (ADR-0012 §1, pinned by `apps/kobato/tests/arch/package-dag.test.ts`):

1. **`packages/api` imports no workspace package — its `src/floor/` is self-contained — and never an app; `@kobato/sdk`
   imports `@kobato/api` only, never `packages/server`, `packages/db`, or `packages/fonts`, and never an app.**
2. **`packages/base` may be imported by every module; `packages/server`, `packages/db`, and `packages/fonts` are mounted
   only by `apps/kobato`, its tests, and the tools.**

`@kobato/base` depends on `@kobato/api` alone: its helpers consume the contract's floor vocabulary
(`@kobato/api/floor/...`), and the contract validates post/page bodies with its own `floor/lexical` schemas (ADR-0012
§1). `@kobato/sdk` sits beside the contract on the same step — `api` ← `sdk`, beside `api` ← `base` — and nothing else
under `packages/` imports it; the server implements the contract and never depends on the sdk.
