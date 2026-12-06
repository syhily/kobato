import type { Plugin } from 'vite'

import { testProject } from '@kobato/test/projects/test-project'

export const DEMO_UNIT_INCLUDE = ['apps/inkling-demo/tests/unit/**/*.test.{ts,tsx}'] as const

export function demoUnitProject(plugins: Array<Plugin | Plugin[]>) {
  return testProject({
    name: 'demo-unit',
    plugins: plugins.flat(),
    pool: 'vmThreads',
    environment: 'jsdom',
    setupFiles: ['@kobato/test/setup/dom'],
    include: [...DEMO_UNIT_INCLUDE],
  })
}
