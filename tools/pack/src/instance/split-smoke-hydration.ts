import type { SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { writeLine } from '@kobato/pack/instance/process'
import { check } from '@kobato/pack/instance/split-smoke-context'
import {
  assertHydratedSigninForm,
  describeHeadlessChrome,
  dumpDom,
  headlessChrome,
} from '@kobato/pack/instance/split-smoke-probes'

export async function runHydrationPhase(ctx: SmokeContext): Promise<void> {
  const chrome = headlessChrome()
  if (chrome !== null) {
    await check(ctx, 'browser: kobato /admin/signin hydrates into the real login form', async () => {
      const dom = await dumpDom(ctx, ctx.kobatoOrigin, '/admin/signin', chrome)
      return assertHydratedSigninForm(dom, 'kobato origin')
    })
    await check(ctx, 'browser: sayaka-forwarded /admin/signin hydrates into the real login form', async () => {
      const dom = await dumpDom(ctx, ctx.sayakaOrigin, '/admin/signin', chrome)
      return assertHydratedSigninForm(dom, 'sayaka origin')
    })
    await check(ctx, 'browser: anonymous /admin/ through sayaka ends on the signin form', async () => {
      const dom = await dumpDom(ctx, ctx.sayakaOrigin, '/admin/', chrome)
      return assertHydratedSigninForm(dom, 'anonymous /admin/')
    })
  } else {
    writeLine(`  SKIP  browser SPA hydration checks — headless Chrome: ${describeHeadlessChrome(null)}`)
  }
}
