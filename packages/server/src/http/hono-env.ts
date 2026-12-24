import type { Env as HonoPinoEnv } from 'hono-pino'

import type { HandlerContext } from './request-context'

type BaseEnv = {
  Variables: {
    requestId: string
    requestContext: HandlerContext
  }
}

export type Env = BaseEnv & HonoPinoEnv
