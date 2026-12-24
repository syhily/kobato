import type { Plugin, ServerHook, ViteDevServer } from 'vite'

export async function invokeConfigureServerHook(plugin: Plugin, server: ViteDevServer): Promise<void> {
  const hook = plugin.configureServer
  if (hook === undefined) {
    throw new Error(`Plugin ${plugin.name} has no configureServer hook`)
  }
  const fn: ServerHook = typeof hook === 'function' ? hook : hook.handler
  await Reflect.apply(fn, undefined, [server])
}
