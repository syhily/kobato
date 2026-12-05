import type { SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { fetchManual } from '@kobato/pack/instance/process'
import { check } from '@kobato/pack/instance/split-smoke-context'
import { SMOKE_FONT_HASH } from '@kobato/pack/instance/split-smoke-fixtures'

export async function runCookieHygienePhase(ctx: SmokeContext): Promise<void> {
  await check(
    ctx,
    'public resources answered through sayaka carry no Set-Cookie while the home document still mints __csrf',
    async () => {
      for (const path of [
        '/feed',
        '/sitemap.xml',
        '/robots.txt',
        '/manifest.webmanifest',
        '/favicon.svg',
        '/images/open-graph.png',
        '/images/calendar/2026/0617.png',
        '/images/avatar/abcdef0123456789.png',
        '/fonts/embedded/' + SMOKE_FONT_HASH + '/chunk-001.woff2',
        '/storage/images/split-smoke.jpg',
      ]) {
        const res = await fetchManual(`${ctx.sayakaOrigin}${path}`)
        if (![200, 302].includes(res.status)) {
          throw new Error(`${path} answered ${res.status}`)
        }
        if (res.headers.getSetCookie().length > 0) {
          throw new Error(`${path} carried Set-Cookie: ${res.headers.getSetCookie().join('; ')}`)
        }
      }
      const home = await fetchManual(`${ctx.sayakaOrigin}/`)
      if (home.status !== 200) {
        throw new Error(`home document answered ${home.status}`)
      }
      if (!home.headers.getSetCookie().some((cookie) => cookie.startsWith('__csrf='))) {
        throw new Error('home document no longer relays the anonymous __csrf cookie')
      }
      return '4 resources cookie-free, home document still relays __csrf'
    },
  )
}
