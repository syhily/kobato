import process from 'node:process'
export const vitestTestBase = {
  globals: false,
  silent: 'passed-only',
  environment: 'node',
  pool: 'threads',
  isolate: true,
  testTimeout: Number(process.env.VITEST_TEST_TIMEOUT ?? 10_000),
  unstubGlobals: true,
  unstubEnvs: true,
} as const
