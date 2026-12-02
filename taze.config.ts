import { defineConfig } from 'taze'

export default defineConfig({
  force: true,
  write: true,
  install: true,
  update: true,
  mode: 'latest',
  recursive: true,
  depFields: {
    overrides: true,
    dependencies: true,
    devDependencies: true,
    peerDependencies: true,
    optionalDependencies: true,
  },
  packageMode: {
    '@duckdbfan/drizzle-duckdb': 'next',
    '@orpc/client': 'next',
    '@orpc/contract': 'next',
    '@orpc/server': 'next',
    '@orpc/tanstack-query': 'next',
    '@types/node': 'minor',
    'drizzle-kit': 'next',
    'drizzle-orm': 'next',
    pnpm: 'stable',
  },
})
