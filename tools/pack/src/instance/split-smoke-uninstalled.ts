import type { SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { SUITE_FETCH_TIMEOUT_MS, fetchManual, writeLine } from '@kobato/pack/instance/process'
import {
  assertHydratedSetupForm,
  describeHeadlessChrome,
  dumpDom,
  headlessChrome,
} from '@kobato/pack/instance/split-smoke-chrome'
import { check } from '@kobato/pack/instance/split-smoke-context'
import { extractAssetUrls } from '@kobato/pack/instance/split-smoke-probes'

export async function runUninstalledPhase(ctx: SmokeContext): Promise<void> {
  await check(ctx, 'uninstalled: sayaka / redirects to /admin/setup', async () => {
    const res = await fetchManual(`${ctx.sayakaOrigin}/`)
    if (
      res.status !== 303 ||
      new URL(res.headers.get('location') ?? '', ctx.sayakaOrigin).pathname !== '/admin/setup'
    ) {
      throw new Error(`got ${res.status} location=${res.headers.get('location') ?? '(none)'}`)
    }
    return '303 → /admin/setup'
  })
  await check(ctx, 'uninstalled: /admin/setup serves through sayaka with only reachable assets', async () => {
    const res = await fetchManual(`${ctx.sayakaOrigin}/admin/setup`)
    if (res.status !== 200) {
      throw new Error(`got ${res.status}`)
    }
    const body = await res.text()
    const urls = extractAssetUrls(body, /(?:src|href)="(\/admin\/assets\/[^"]+)"/g)
    if (urls.length === 0) {
      throw new Error('no /admin/assets/* references in the setup shell')
    }
    for (const url of urls) {
      const asset = await fetchManual(`${ctx.sayakaOrigin}${url}`)
      if (asset.status !== 200) {
        throw new Error(`${url} answered ${asset.status} through sayaka on the uninstalled instance`)
      }
    }
    return `200, ${urls.length} asset(s) reachable`
  })
  await check(
    ctx,
    'uninstalled: the setup shell branding answers 200 with image content types through sayaka',
    async () => {
      const cases: Array<[string, string]> = [
        ['/logo-large.svg', 'image/svg+xml'],
        ['/logo-large-dark.svg', 'image/svg+xml'],
        ['/favicon.svg', 'image/svg+xml'],
        ['/favicon.ico', 'image/x-icon'],
        ['/apple-touch-icon.png', 'image/png'],
      ]
      for (const [path, contentType] of cases) {
        const res = await fetchManual(
          `${ctx.sayakaOrigin}${path}`,
          { headers: { 'sec-fetch-dest': 'image' } },
          SUITE_FETCH_TIMEOUT_MS,
        )
        if (res.status !== 200) {
          throw new Error(`${path} answered ${res.status} while no admin exists`)
        }
        if (res.headers.get('content-type') !== contentType) {
          throw new Error(`${path} content-type ${res.headers.get('content-type')}, expected ${contentType}`)
        }
      }
      return `5 branding asset(s) 200 pre-install`
    },
  )

  const chrome = headlessChrome()
  if (chrome !== null) {
    await check(ctx, 'browser: uninstalled sayaka /admin/setup hydrates into the setup-token form', async () => {
      const dom = await dumpDom(ctx, ctx.sayakaOrigin, '/admin/setup', chrome)
      return assertHydratedSetupForm(dom, 'uninstalled sayaka /admin/setup')
    })
    await check(ctx, 'browser: uninstalled sayaka /admin/setup renders the brand logo images', async () => {
      const dom = await dumpDom(ctx, ctx.sayakaOrigin, '/admin/setup', chrome)
      if (!dom.includes('src="/logo-large.svg"')) {
        throw new Error('no /logo-large.svg <img> in the hydrated setup DOM')
      }
      if (!dom.includes('src="/logo-large-dark.svg"')) {
        throw new Error('no /logo-large-dark.svg <img> in the hydrated setup DOM')
      }
      return 'both logo imgs rendered in the hydrated setup DOM'
    })
    await check(ctx, 'browser: uninstalled kobato /admin/setup hydrates into the setup-token form', async () => {
      const dom = await dumpDom(ctx, ctx.kobatoOrigin, '/admin/setup', chrome)
      return assertHydratedSetupForm(dom, 'uninstalled kobato /admin/setup')
    })
    await check(
      ctx,
      'browser: uninstalled /admin/signin ends on the setup-token form, not a redirect loop',
      async () => {
        const dom = await dumpDom(ctx, ctx.sayakaOrigin, '/admin/signin', chrome)
        return assertHydratedSetupForm(dom, 'uninstalled /admin/signin')
      },
    )
  } else {
    writeLine(`  SKIP  uninstalled-instance browser checks — headless Chrome: ${describeHeadlessChrome(null)}`)
  }
}
