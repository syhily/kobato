import { format } from 'date-fns'

import { type OgWarmTarget, wireContentRenderWarmup } from '../../domains/content/render-warmup'
import { resolveAppLocalization } from '../../floor/settings/app-localization'
import { getBlogSettingsSnapshotSync } from '../../floor/settings/snapshot'
import { APP_VERSION } from '../../infra/app-identity'
import { through } from '../../infra/cache/registry'
import { getLogger } from '../../infra/logger'
import { renderCalendar } from '../calendar/render'
import { drawOpenGraph } from '../og/render'

const log = getLogger('render.warmup')

function warmContentCaches(og: OgWarmTarget): void {
  const snapshot = getBlogSettingsSnapshotSync()
  const localization = resolveAppLocalization(snapshot)

  void through('og', { ...og, settingsRevision: localization.revisions.og }, () =>
    drawOpenGraph(og, snapshot.bundle),
  ).catch((err: unknown) => {
    log.warn('OG render warmup failed', {
      slug: og.slug,
      err: err instanceof Error ? err.message : String(err),
    })
  })

  const today = new Date()
  for (const theme of ['light', 'dark'] as const) {
    const date = format(today, 'yyyy-MM-dd')
    void through(
      'calendar',
      {
        date,
        theme,
        locale: localization.locale,
        version: APP_VERSION,
        settingsRevision: localization.revisions.calendar,
      },
      () => renderCalendar(today, theme, localization.locale, snapshot.bundle),
    ).catch((err: unknown) => {
      log.warn('calendar render warmup failed', {
        date,
        theme,
        err: err instanceof Error ? err.message : String(err),
      })
    })
  }
}

wireContentRenderWarmup(warmContentCaches)
