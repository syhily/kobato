# `@kobato/tsconfig`

Owns the workspace TypeScript base configuration: configuration-only, no runtime source or internal dependencies. Every
workspace package extends `@kobato/tsconfig/tsconfig.base.json` and declares it as a devDependency.

`tsconfig.base.json` carries compiler options only — no `paths`. Workspace packages resolve through their own
`package.json` `exports` (root `AGENTS.md`, import conventions); the only `paths` in the workspace are the app aliases
each app declares in its own `tsconfig.json` — `@/*` → `src/*` and `@tests/*` → `tests/*` for `apps/kobato` and
`apps/sayaka`, `@/*` for `apps/inkling-demo` — so the base holds no app knowledge and a child config never repeats a
table (`paths` replaces wholesale on `extends`). `apps/kobato/tests/arch/package-dag.test.ts` pins it: the base declares
no `paths`, exactly the three app tsconfigs do, and every workspace specifier resolves through exports or the importing
app's aliases.
