import type { Env } from '@/server/hono-env'

import { createHonoServer } from '@/server/hono/node'
import { setLifecycleHttpServer } from '@/server/lifecycle'
import { buildLoadContext, configurePerimeter } from '@/server/perimeter'

const app = await createHonoServer<Env>({
  configure: configurePerimeter,
  getLoadContext: buildLoadContext,
  onServe: setLifecycleHttpServer,
})

export default app
