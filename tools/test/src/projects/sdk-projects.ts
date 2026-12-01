import { isoProject, isoTestGlob } from '@kobato/test/projects/iso-project'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { vitestTestBase } from '@kobato/test/vitest.base'
import { testDefine } from '@kobato/test/vitest.define'
import path from 'node:path'
import { configDefaults, defineConfig } from 'vitest/config'

const UNIT_TREE = 'packages/sdk/tests/unit'
const UNIT_SETUP = '@kobato/test/setup/node'
const WEB_TREE = 'packages/sdk/tests/web'
const WEB_SETUP = path.resolve(REPO_ROOT, 'packages/sdk/tests/setup.web.ts')

export const sdkProjects = [
  defineConfig({
    root: REPO_ROOT,
    resolve: { tsconfigPaths: true },
    define: testDefine,
    test: {
      ...vitestTestBase,
      name: 'sdk-unit',
      include: [`${UNIT_TREE}/**/*.test.{ts,tsx}`],
      exclude: [...configDefaults.exclude, isoTestGlob(UNIT_TREE)],
      setupFiles: [UNIT_SETUP],
    },
  }),
  isoProject({ name: 'sdk-iso-unit', tree: UNIT_TREE, setupFiles: [UNIT_SETUP] }),
  defineConfig({
    root: REPO_ROOT,
    resolve: { tsconfigPaths: true },
    define: testDefine,
    test: {
      ...vitestTestBase,
      name: 'sdk-web-unit',
      pool: 'vmThreads',
      environment: 'jsdom',
      setupFiles: [WEB_SETUP],
      server: { deps: { inline: ['@testing-library/jest-dom'] } },
      include: [`${WEB_TREE}/**/*.test.{ts,tsx}`],
    },
  }),
]
