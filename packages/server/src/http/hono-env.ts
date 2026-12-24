import type { Env as HonoPinoEnv } from 'hono-pino'

import type { RequestContext } from './request-context'

type BaseEnv = {
  Variables: {
    requestId: string
    requestContext: RequestContext
  }
}

export type Env = BaseEnv & HonoPinoEnv
