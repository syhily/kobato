import type { Plugin } from 'vite'

import { REPO_ROOT } from '@kobato/test/repo-root'
import { vitestTestBase } from '@kobato/test/vitest.base'
import { testDefine } from '@kobato/test/vitest.define'
import { configDefaults, defineConfig } from 'vitest/config'

type TestProjectOptions = {
  name: string
  include: readonly string[]
  setupFiles: readonly string[]
  exclude?: readonly string[]
  plugins?: readonly Plugin[]
  pool?: 'threads' | 'vmThreads' | 'forks'
  environment?: 'node' | 'jsdom' | 'happy-dom'
  isolate?: true
  inlineDeps?: readonly string[]
  testTimeout?: number
  hookTimeout?: number
  execArgv?: readonly string[]
  fileParallelism?: boolean
}

export function testProject(options: TestProjectOptions) {
  return defineConfig({
    root: REPO_ROOT,
    ...(options.plugins === undefined ? {} : { plugins: [...options.plugins] }),
    resolve: { tsconfigPaths: true },
    define: testDefine,
    test: {
      ...vitestTestBase,
      name: options.name,
      include: [...options.include],
      exclude: [...configDefaults.exclude, ...(options.exclude ?? [])],
      setupFiles: [...options.setupFiles],
      ...(options.pool === undefined ? {} : { pool: options.pool }),
      ...(options.environment === undefined ? {} : { environment: options.environment }),
      ...(options.isolate === undefined ? {} : { isolate: options.isolate }),
      ...(options.inlineDeps === undefined ? {} : { server: { deps: { inline: [...options.inlineDeps] } } }),
      ...(options.testTimeout === undefined ? {} : { testTimeout: options.testTimeout }),
      ...(options.hookTimeout === undefined ? {} : { hookTimeout: options.hookTimeout }),
      ...(options.execArgv === undefined ? {} : { execArgv: [...options.execArgv] }),
      ...(options.fileParallelism === undefined ? {} : { fileParallelism: options.fileParallelism }),
    },
  })
}
