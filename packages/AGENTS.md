# Packages umbrella conventions

`packages/` holds every product package (`packages/<name>` ↔ `@kobato/<name>`). It is an UMBRELLA directory — not a
package itself, with no manifest and no test tree of its own (the packages' projects live in `tools/test/src/projects/`;
cross-package contract pins in `apps/kobato/tests/arch`).

Eight packages, by who may import what (every declared edge and every `src/` target is pinned by
`apps/kobato/tests/arch/package-dag.test.ts`):

| Package    | Visibility    | Depends on               | Holds                                                                                                                                     |
| ---------- | ------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `api`      | public        | no kobato package        | the contract (`contracts`, `rpc`, `client`) and the wire vocabulary (`floor`) — the semantics the backend and the front-ends both execute |
| `sdk`      | public        | `api`                    | what an application standing in front of kobato needs: the perimeter, the browser assembly, the rendered-card runtime, the testing kit    |
| `document` | private       | `api`                    | the stored document model: React-free nodes, serialization, and projection readers                                                        |
| `db`       | private       | `api`, `document`        | persistence                                                                                                                               |
| `server`   | private       | `api`, `db`, `document`  | the API implementation and the boot sequence                                                                                              |
| `inkling`  | private       | `api`, `sdk`, `document` | the editor over the document model                                                                                                        |
| `fonts`    | private addon | none in `src/`           | the Rust font-slicing addon, reached only through `nativeRequire` with a specifier string                                                 |
| `warmup`   | private       | `api`                    | the route-warmup Vite plugin and run time the React Router front-ends share                                                               |

The two PUBLIC packages are the ones an external front-end imports and that will be published; every other package is
kobato's own, never published. There is no floor package and no design-system package. One placement rule replaces the
floor: a module goes to `api` — beside the vocabulary it belongs to — when the backend and the front-ends both execute
it or when it is a pure derivation over the wire's vocabulary; to `sdk` when only the front side needs it (React, the
DOM, the perimeter); to `server` when only the backend needs it (`db` when it is persistence); to the one application
that needs it — the design system is the kobato app's (`apps/kobato/src/ui/design`); and to the side that owns the build
pipeline for build-time identity and distribution contracts. A compile-time global (`__APP_*__`) is never read by a
package.

## Direction rules

- **`packages/api` imports no kobato package and no framework — not even as a type**: its external specifiers are
  exactly the allow-list of `apps/kobato/tests/arch/public-packages-manifest.test.ts`, and the wire's structural types
  (`LexicalEditorState`, `SeoMetaDescriptor`) are its own, not a framework's. `@kobato/sdk` imports `@kobato/api` only.
  Neither ever imports an app.
- **The public packages publish a truthful manifest** (`apps/kobato/tests/arch/public-packages-manifest.test.ts`):
  runtime imports under `dependencies`, the frameworks that must stay one copy in the consumer (`@orpc/*`, `hono`,
  `react`, `react-dom`, `@tanstack/react-query`) under `peerDependencies` — repeated in `devDependencies` so the package
  resolves them locally — and `files: ["src"]`; the `./tests/*` export entries are workspace-only and ship nowhere.
  `private` stays `true` and the export targets stay `.ts` until the publishing format is decided.
- The line between the two public packages is stability: `@kobato/api` is the wire — it changes with a kobato major;
  `@kobato/sdk` is the kit — versioned with kobato, with no compatibility promise beyond the wire.
- **The workspace consumes the sdk**: kobato's own front-end and the editor are the sdk's in-repo importers, so the
  published kit is exercised by every `pnpm test` and `pnpm run build`. `@kobato/server` and `@kobato/db` import neither
  the sdk nor the editor — the backend reaches the stored document model through `@kobato/document`.
- **`packages/server`, `packages/db`, and `packages/fonts` are mounted only by `apps/kobato`, its tests, and the
  tools.** `apps/sayaka` reaches `@kobato/api`, `@kobato/sdk`, and `@kobato/warmup`; `apps/inkling-demo` reaches
  `inkling`, `document`, `sdk`, and `api`.
