import type { Config as ReactRouterConfig } from '@react-router/dev/config'
import type { Plugin, UserConfig } from 'vite'

import honoDevServer from '@hono/vite-dev-server'
import nodeAdapter from '@hono/vite-dev-server/node'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { invokeConfigureServerHook } from '@kobato/pack/vite/dev-server-hook'
import { exposeViteDevServer, forceDevMode, remoteAddressMiddleware } from '@kobato/pack/vite/hono-dev-host'
import fs from 'node:fs'
import path from 'node:path'

interface ReactRouterHonoServerEnv {
  readonly REACT_ROUTER_HONO_SERVER_BUILD_DIRECTORY: string
  readonly REACT_ROUTER_HONO_SERVER_ASSETS_DIR: string
  readonly REACT_ROUTER_HONO_SERVER_BASENAME: string
}

type MetaEnv<T> = {
  [K in keyof T as `import.meta.env.${string & K}`]: T[K]
}

type ReactRouterHonoServerPluginOptions = {
  serverEntryPoint?: string
}

export function reactRouterHonoServer(options: ReactRouterHonoServerPluginOptions = {}): Plugin {
  let pluginConfig: PluginConfig
  let devServerPlugin: Plugin | undefined

  return {
    name: 'react-router-hono-server',
    enforce: 'post',
    async config(config, _env) {
      pluginConfig = resolvePluginConfig(config, options)
      if (!pluginConfig) {
        return
      }

      return {
        define: {
          'import.meta.env.REACT_ROUTER_HONO_SERVER_BUILD_DIRECTORY': JSON.stringify(pluginConfig.buildDirectory),
          'import.meta.env.REACT_ROUTER_HONO_SERVER_ASSETS_DIR': JSON.stringify(pluginConfig.assetsDir),
          'import.meta.env.REACT_ROUTER_HONO_SERVER_BASENAME': JSON.stringify(pluginConfig.basename),
        } satisfies MetaEnv<ReactRouterHonoServerEnv>,
        ssr: {
          noExternal: [],
        },
      } satisfies UserConfig
    },
    async configureServer(server) {
      forceDevMode()

      exposeViteDevServer(server)

      if (!pluginConfig || devServerPlugin) {
        return
      }

      devServerPlugin = honoDevServer({
        adapter: nodeAdapter,
        injectClientScript: false,
        entry: pluginConfig.serverEntryPoint,
        export: 'default',
        exclude: [
          new RegExp(
            `^(?=\\/${pluginConfig.appDirectory.replace(/^[/\\]+|[/\\]+$/g, '').replaceAll(/[/\\]+/g, '/')}\\/)((?!.*\\.data(\\?|$)).*\\..*(\\?.*)?$)`,
          ),
          new RegExp(
            `^(?=\\/${
              pluginConfig.appDirectory
                .replace(/^[/\\]+|[/\\]+$/g, '')
                .replaceAll(/[/\\]+/g, '/')
                .split('/')[0]
            }\\/)((?!.*\\.data(\\?|$)).*\\..*(\\?.*)?$)`,
          ),
          /\?import(\?.*)?$/,
          /^\/@.+$/,
          /^\/node_modules\/.*/,
          `^(?=\\/${pluginConfig.appDirectory.replace(/^[/\\]+|[/\\]+$/g, '').replace(/[/\\]+/g, '/')}/**/.*/**)`,
          `^(?=\\/${
            pluginConfig.appDirectory
              .replace(/^[/\\]+|[/\\]+$/g, '')
              .replace(/[/\\]+/g, '/')
              .split('/')[0]
          }/**/.*/**)`,
        ],
      })

      server.middlewares.use(remoteAddressMiddleware())
      await invokeConfigureServerHook(devServerPlugin, server)
    },
  }
}

interface ReactRouterPluginContext {
  reactRouterConfig: Required<ReactRouterConfig>
  rootDirectory: string
}

function isReactRouterPluginContext(value: unknown): value is ReactRouterPluginContext {
  if (!isRecord(value) || !isRecord(value.reactRouterConfig) || typeof value.rootDirectory !== 'string') {
    return false
  }
  const rr = value.reactRouterConfig
  return (
    typeof rr.appDirectory === 'string' &&
    typeof rr.buildDirectory === 'string' &&
    typeof rr.serverBuildFile === 'string' &&
    typeof rr.basename === 'string'
  )
}

function resolvePluginConfig(config: UserConfig, options: ReactRouterHonoServerPluginOptions) {
  const rawContext: unknown = isRecord(config) ? Reflect.get(config, '__reactRouterPluginContext') : undefined
  if (!isReactRouterPluginContext(rawContext)) {
    return null
  }

  const { reactRouterConfig, rootDirectory } = rawContext
  const buildDirectory = path.relative(rootDirectory, reactRouterConfig.buildDirectory)
  const appDirectory = path.relative(rootDirectory, reactRouterConfig.appDirectory)
  const assetsDir = config.build?.assetsDir || 'assets'
  const serverEntryPoint = options.serverEntryPoint || findDefaultServerEntry(rootDirectory, appDirectory)

  return {
    rootDirectory,
    buildDirectory,
    appDirectory,
    assetsDir,
    serverEntryPoint,
    basename: reactRouterConfig.basename,
  }
}

type PluginConfig = ReturnType<typeof resolvePluginConfig>

function findDefaultServerEntry(rootDirectory: string, appDirectory: string): string {
  const fileWay = `${appDirectory}/server.ts`
  const folderWay = `${appDirectory}/server/index.ts`

  if (fs.existsSync(path.resolve(rootDirectory, fileWay))) {
    return fileWay
  }

  if (fs.existsSync(path.resolve(rootDirectory, folderWay))) {
    return folderWay
  }

  throw new Error(`No server entry point found at ${fileWay} or ${folderWay} — pass serverEntryPoint explicitly`)
}
