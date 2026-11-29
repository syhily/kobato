# SDK umbrella conventions

`sdks/` is the public surface (ADR-0012 §1): the packages an external user imports and that will be published. It is an
UMBRELLA directory — not a package, with no manifest and no test tree of its own (each package's projects live in
`tools/test/src/projects/`; cross-package contract pins in `apps/kobato/tests/arch`).

- `api/` — `@kobato/api`: the contract, the oRPC procedure metadata, the React-free client transport, and the built-in
  frontend's browser assembly (`api/AGENTS.md`).
- `ui/` — `@kobato/ui`: the shared front-end library — the design system, the document shell, and the features both
  front-ends render that call the contract (the notifications family, `use-logout`, `toast-api-error`) (`ui/AGENTS.md`).
- `inkling/` — `@kobato/inkling`: the Lexical editor with a React-free `/headless/` document model
  (`inkling/AGENTS.md`).
- `comments/` — `@kobato/comments` (private, never published): the comment surface — the Markdown comment editor, the
  content renderer, and the viewport zoom lock — importing the api browser assembly and `@kobato/ui`, never Inkling
  (`comments/AGENTS.md`).
- `perimeter/` — `@kobato/perimeter`: the Hono layer every front-end standing in front of a kobato backend needs —
  forwarding of `/rpc`, `/admin`, and `/editor`, the two inbound protocol relays (RUM intake, Webmention receive), the
  trusted-proxy visitor address, and the scheme fix — taking its facts as options, never an environment variable
  (`perimeter/AGENTS.md`).

Two rules carry the root (ADR-0012 §1, pinned by `apps/kobato/tests/arch/package-dag.test.ts`):

1. **An sdk package never imports `packages/*` or an app.**
2. **Nothing imports `packages/*`** except the app that mounts it, its tests, and the tools.

Direction among the sdks: `shared/*` ← `api` ← `ui` ← `inkling` and `shared/*` ← `api` ← `ui` ← `comments` — the two top
packages never import each other, and an sdk imports the shared leaves and the sdk packages below it, never one above.
`@kobato/perimeter` sits beside `ui` on the same step: `shared/*` ← `api` ← `perimeter`; no sdk imports it.
`@kobato/api` imports the shared leaves only: the contract validates post/page/comment bodies with the floor's
`@kobato/base/lexical` schemas (ADR-0012 §1). `@kobato/ui` imports `@kobato/api`, the shared leaves, and React Router
where a feature needs it; it never imports an app or the workspace (ADR-0012 §3).
