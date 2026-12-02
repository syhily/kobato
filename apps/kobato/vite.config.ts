import type { ConfigEnv, Plugin, UserConfig } from 'vite'

import { appDefines, readAppPackage } from '@kobato/pack/vite/app-metadata'
import { frontEndConfig } from '@kobato/pack/vite/front-end-config'
import { honoDevHost } from '@kobato/pack/vite/hono-dev-host'
import { inlinePackageDataPlugin } from '@kobato/pack/vite/inline-package-data'
import { sanitizeEngineAliasPlugin } from '@kobato/pack/vite/sanitize-engine-alias'
import { processWorkerEntryPlugin } from '@kobato/server/infra/image/worker-entry-plugin'
import { defineConfig } from 'vite'
import svgr from 'vite-plugin-svgr'

const SERVER_ENTRY = 'src/server.ts'
const CLI_ENTRY = 'src/cli.ts'
const SPA_PATHS: readonly RegExp[] = [/^\/$/, /^\/admin(?:\/|$)/]

function editorDocumentRewritePlugin(): Plugin {
  return {
    name: 'kobato-editor-document-rewrite',
    enforce: 'pre',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = req.url ?? ''
        if (url === '/editor' || url.startsWith('/editor/')) {
          req.url = `/admin${url}`
        }
        next()
      })
    },
  }
}

const workspace = frontEndConfig({
  appDir: 'apps/kobato',
  port: 4321,
  base: ({ isPreview }) => (isPreview ? '/' : '/admin/'),
  optimizeDeps: true,
  plugins: {
    leading: [editorDocumentRewritePlugin(), honoDevHost({ entry: SERVER_ENTRY, exclude: SPA_PATHS })],
    trailing: [svgr()],
  },
  server: {
    host: '127.0.0.1',
  },
})

function backendBundle(): UserConfig {
  return {
    ssr: {
      noExternal: true,
      target: 'node',
    },
    builder: {
      buildApp: async (builder) => {
        await builder.build(builder.environments.ssr)
      },
    },
    environments: {
      ssr: {
        resolve: {
          conditions: ['node'],
        },
        build: {
          emitAssets: true,
          outDir: 'build/server',
          emptyOutDir: true,
          chunkSizeWarningLimit: 500,
          rolldownOptions: {
            input: { index: SERVER_ENTRY, cli: CLI_ENTRY },
            external: [/^@duckdb\/node-bindings-/, /^@napi-rs\/canvas-/],
            output: {
              entryFileNames: '[name].js',
              chunkFileNames: 'assets/[name]-[hash].js',
            },
            onLog(level, log, defaultHandler) {
              if (log.code === 'MODULE_LEVEL_DIRECTIVE') {
                return
              }
              defaultHandler(level, log)
            },
          },
        },
      },
    },
    plugins: [sanitizeEngineAliasPlugin(), inlinePackageDataPlugin(), processWorkerEntryPlugin()],
    resolve: {
      tsconfigPaths: true,
    },
    define: appDefines(readAppPackage()),
  }
}

export default defineConfig((env: ConfigEnv) => (env.isSsrBuild ? backendBundle() : workspace(env)))
