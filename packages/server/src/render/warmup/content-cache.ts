import type { OgWarmTarget } from '@kobato/server/domains/publishing/types'

import { wireContentRenderWarmup } from '@kobato/server/domains/publishing/render-warmup'
import { resolveAppLocalization } from '@kobato/server/floor/settings/app-localization'
import { getBlogSettingsSnapshotSync } from '@kobato/server/floor/settings/snapshot'
import { APP_VERSION } from '@kobato/server/infra/app-identity'
import { through } from '@kobato/server/infra/cache/registry'
import { getLogger } from '@kobato/server/infra/logger'
import { renderCalendar } from '@kobato/server/render/calendar/render'
import { drawOpenGraph } from '@kobato/server/render/og/render'
import { format } from 'date-fns'
import { Buffer } from 'node:buffer'
import z from 'zod'

const renderedImageBufferSchema = z.instanceof(Buffer)

const log = getLogger('render.warmup')

function warmContentCaches(og: OgWarmTarget): void {
  const snapshot = getBlogSettingsSnapshotSync()
  const localization = resolveAppLocalization(snapshot)

  void through('og', { ...og, settingsRevision: localization.revisions.og }, renderedImageBufferSchema, () =>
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
      renderedImageBufferSchema,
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
