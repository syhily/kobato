import type { Env as HonoPinoEnv } from 'hono-pino'

import type { SayakaRequestContext } from '@/server/request-context'

type BaseEnv = {
  Variables: {
    requestId: string
    sayaka: SayakaRequestContext
  }
}

export type Env = BaseEnv & HonoPinoEnv
