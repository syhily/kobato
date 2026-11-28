# `@kobato/tsconfig`

Owns the workspace TypeScript base configuration: configuration-only, no runtime source or internal dependencies. Every
workspace package extends `@kobato/tsconfig/tsconfig.base.json` and declares it as a devDependency.

`tsconfig.base.json` is the single path table (`apps/kobato/tests/arch/package-dag.test.ts` pins the table's required
rows, every row's on-disk target, and Inkling's exact-file lean-entry set): one `@kobato/<name>/*` → `<dir>/src/*` row
and one `@kobato/<name>/tests/*` → `<dir>/tests/*` row per workspace package, the app aliases `@/*` / `@tests/*` (the
kobato app's `apps/kobato` source — the workspace SPA and the backend entry — and its tests) and `@sayaka/*` /
`@sayaka/tests/*`, the demo's package-style alias `@kobato/inkling-demo/*`, Inkling's extra rows — the private
`@kobato/inkling-internal/*` wildcard, the `headless` and `host-cards` entries, and the exact-file lean entries
`@kobato/comments` consumes — and the stylesheet/asset sub-path rows (`@kobato/inkling/styles/*`,
`@kobato/inkling/assets/*`, `@kobato/comments/styles/*`) plus `@kobato/font-split/scripts/*`: an app imports itself
through its aliases, a package through its own `@kobato/<name>/<path>` row, never through a relative specifier.
