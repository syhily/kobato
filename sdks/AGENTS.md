# SDK umbrella conventions

`sdks/` is the public surface (ADR-0012 §1): the packages an external user imports and that will be published. It is an
UMBRELLA directory — not a package, with no manifest and no test tree of its own (each package's projects live in
`tools/test/src/projects/`; cross-package contract pins in `apps/kobato/tests/arch`).

- `api/` — `@kobato/api`: the contract the server implements — the oRPC procedure metadata, the React-free client
  transport, and the built-in frontend's browser assembly (`api/AGENTS.md`).
- `ui/` — `@kobato/ui`: the shared front-end library — the design system, the document shell, and the features both
  front-ends render that call the contract (the notifications family, `use-logout`, `toast-api-error`) (`ui/AGENTS.md`).
- `inkling/` — `@kobato/inkling`: the Lexical editor with a React-free `/headless/` document model
  (`inkling/AGENTS.md`).
- `comments/` — `@kobato/comments` (private, never published): the comment surface — the Markdown comment editor and the
  content renderer — importing the api browser assembly and `@kobato/ui`, never Inkling (`comments/AGENTS.md`).

The sdk for an application standing in front of a kobato backend — forwarding of `/rpc`, `/admin`, and `/editor`, the
two inbound protocol relays (RUM intake, Webmention receive), the trusted-proxy visitor address, and the scheme fix,
taking its facts as options and never an environment variable — is `@kobato/sdk` under `packages/`, not an sdks package:
it depends on `@kobato/api` and the floor, nothing else of kobato, and the server implements the contract and never
depends on it (`packages/sdk/AGENTS.md`).

Two rules carry the root (ADR-0012 §1, pinned by `apps/kobato/tests/arch/package-dag.test.ts`):

1. **An sdks package imports `packages/base` and never another `packages/*` package or an app; `@kobato/sdk` imports
   `@kobato/api` and `packages/base`, never `packages/server`, `packages/db`, or `packages/fonts`, and never an app.**
2. **`packages/base` may be imported by every module; `packages/server`, `packages/db`, and `packages/fonts` are mounted
   only by `apps/kobato`, its tests, and the tools.**

Direction among the sdks: `@kobato/base` ← `api` ← `ui` ← `inkling` and `@kobato/base` ← `api` ← `ui` ← `comments` — the
two top packages never import each other, and an sdk imports the floor package and the sdk packages below it, never one
above. `@kobato/sdk` sits beside `ui` on the same step: `@kobato/base` ← `api` ← `sdk`; no sdks package imports it.
`@kobato/api` imports `@kobato/base` only: the contract validates post/page bodies with the floor's
`@kobato/base/lexical` schemas (ADR-0012 §1). `@kobato/ui` imports `@kobato/api`, the floor package, and React Router
where a feature needs it; it never imports an app or the workspace (ADR-0012 §3).
