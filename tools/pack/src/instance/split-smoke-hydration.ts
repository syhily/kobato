import type { SmokeContext } from '@kobato/pack/instance/split-smoke-support'

import { writeLine } from '@kobato/pack/instance/process'
import { assertHydratedSigninForm, check, dumpDom, HEADLESS_CHROME } from '@kobato/pack/instance/split-smoke-support'
import { existsSync } from 'node:fs'

export async function runHydrationPhase(ctx: SmokeContext): Promise<void> {
  if (existsSync(HEADLESS_CHROME)) {
    await check(ctx, 'browser: kobato /admin/signin hydrates into the real login form', async () => {
      const dom = await dumpDom(ctx, ctx.kobatoOrigin, '/admin/signin')
      return assertHydratedSigninForm(dom, 'kobato origin')
    })
    await check(ctx, 'browser: sayaka-forwarded /admin/signin hydrates into the real login form', async () => {
      const dom = await dumpDom(ctx, ctx.sayakaOrigin, '/admin/signin')
      return assertHydratedSigninForm(dom, 'sayaka origin')
    })
    await check(ctx, 'browser: anonymous /admin/ through sayaka ends on the signin form', async () => {
      const dom = await dumpDom(ctx, ctx.sayakaOrigin, '/admin/')
      return assertHydratedSigninForm(dom, 'anonymous /admin/')
    })
  } else {
    writeLine(`  SKIP  browser SPA hydration checks — no headless Chrome at ${HEADLESS_CHROME}`)
  }
}
