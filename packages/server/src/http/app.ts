import type { Env } from '@kobato/server/http/hono-env'
import type { HandlerContext } from '@kobato/server/http/orpc-base'

import { TUS_BASE_PATHS } from '@kobato/api/contracts/primitives'
import { formatBytes } from '@kobato/api/floor/settings/format'
import { hydrateBlogSettings } from '@kobato/server/domains/settings/services/hydrate'
import { resolveAppLocalization } from '@kobato/server/floor/settings/app-localization'
import { apiRouter } from '@kobato/server/http/api-router'
import { errorJsonResponse } from '@kobato/server/http/errors'
import { dynamicBodyLimit } from '@kobato/server/http/middlewares/dynamic-body-limit'
import { fixedBodyLimit } from '@kobato/server/http/middlewares/fixed-body-limit'
import {
  isAllowedKobatoRpcMethod,
  kobatoCsrfInterceptor,
  kobatoRpcTimeoutMs,
  kobatoTimeoutInterceptor,
  orpcInputValidationInterceptor,
} from '@kobato/server/http/orpc-base'
import { TusUploadHandlerPlugin } from '@kobato/server/http/plugins/tus-upload-handler-plugin'
import { resolveMaxBodySize } from '@kobato/server/http/request/max-body-size'
import { RPC_BODY_LIMITS } from '@kobato/server/http/request/rpc-body-limits'
import { RateLimitHandlerPlugin } from '@orpc/ratelimit'
import { RPCHandler } from '@orpc/server/fetch'
import {
  GetMethodCsrfProtectionHandlerPlugin,
  SignalSyncHandlerPlugin,
  TimeoutHandlerPlugin,
} from '@orpc/server/plugins'
import { Hono, type Context } from 'hono'

const handler = new RPCHandler(apiRouter, {
  allowMethods: isAllowedKobatoRpcMethod,
  clientInterceptors: [orpcInputValidationInterceptor],
  interceptors: [kobatoTimeoutInterceptor, kobatoCsrfInterceptor],
  plugins: [
    new GetMethodCsrfProtectionHandlerPlugin(),
    new SignalSyncHandlerPlugin(),
    new TimeoutHandlerPlugin({ timeout: ({ procedure }) => kobatoRpcTimeoutMs(procedure) }),
    new RateLimitHandlerPlugin(),
    new TusUploadHandlerPlugin([
      {
        basePath: TUS_BASE_PATHS.admin,
        procedures: {
          append: '/rpc/admin/uploads/append',
          status: '/rpc/admin/uploads/status',
          terminate: '/rpc/admin/uploads/terminate',
        },
      },
      {
        basePath: TUS_BASE_PATHS['account-setup'],
        procedures: {
          append: '/rpc/account/setup/uploads/append',
          status: '/rpc/account/setup/uploads/status',
          terminate: '/rpc/account/setup/uploads/terminate',
        },
      },
    ]),
  ],
})

export function createApiApp(): Hono<Env> {
  const app = new Hono<Env>()

  app.use('/rpc/*', async (c, next) => {
    await hydrateBlogSettings(c.var.requestContext.db)
    await next()
  })

  for (const limit of RPC_BODY_LIMITS) {
    app.use(
      limit.path,
      fixedBodyLimit({
        maxSize: limit.maxBytes,
        onError: (c: Context<Env>) =>
          errorJsonResponse(
            c,
            413,
            limit.messageKey,
            limit.formatMaxBytes === true
              ? { max: formatBytes(limit.maxBytes, { locale: resolveAppLocalization().locale }) }
              : undefined,
          ),
      }),
    )
  }

  app.use(
    dynamicBodyLimit({
      maxSize: resolveMaxBodySize,
      onError: (c) => errorJsonResponse(c, 413, 'error.api.payloadTooLarge'),
    }),
  )

  app.use('/rpc/*', async (c, next) => {
    const responseHeaders = new Headers()
    const rc = c.var.requestContext
    const context: HandlerContext = {
      request: c.req.raw,
      requestFacts: rc.requestFacts,
      session: rc.session,
      viewer: rc.viewer,
      clientAddress: rc.clientAddress,
      responseHeaders,
      markSessionDirty: rc.markSessionDirty,
      db: rc.db,
      settings: rc.settings,
      localization: rc.localization,
    }
    const result = await handler.handle(c.req.raw, { prefix: '/rpc', context })
    if (!result.matched) {
      await next()
      return
    }
    const merged = new Headers(result.response.headers)
    responseHeaders.forEach((value, key) => {
      if (key.toLowerCase() === 'set-cookie') {
        merged.append(key, value)
      } else {
        merged.set(key, value)
      }
    })
    return new Response(result.response.body, {
      status: result.response.status,
      headers: merged,
    })
  })

  return app
}
