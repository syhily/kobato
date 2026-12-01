import { frontEndConfig } from '@kobato/pack/vite/front-end-config'
import { reactRouterHonoServer } from '@kobato/pack/vite/react-router-hono-server'
import { routeWarmupPlugin } from '@kobato/warmup/plugin'
import { defineConfig } from 'vite'
import svgr from 'vite-plugin-svgr'

export default defineConfig(
  frontEndConfig({
    appDir: 'apps/sayaka',
    port: 4322,
    identityDir: 'apps/sayaka',
    serverEntry: 'src/server.ts',
    ssrExternals: ['@napi-rs/canvas'],
    plugins: {
      leading: [reactRouterHonoServer()],
      trailing: [
        svgr(),
        routeWarmupPlugin({
          tier1Routes: ['root', 'routes/layout', 'routes/home'],
          tier2Prefixes: ['routes/'],
          excludedChunkPatterns: ['^canvas-', '^ImageEditorCanvas-', '^qrcode', '^music-player-'],
        }),
      ],
    },
  }),
)
