import type { HandlerContext } from '@kobato/server/http/request-context'
import type { Env as HonoPinoEnv } from 'hono-pino'

type BaseEnv = {
  Variables: {
    requestId: string
    requestContext: HandlerContext
  }
}

export type Env = BaseEnv & HonoPinoEnv
