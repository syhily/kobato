import { defineConfig } from 'taze'

export default defineConfig({
  force: true,
  write: true,
  install: true,
  update: true,
  mode: 'default',
  recursive: true,
  peer: true,
  depFields: {
    overrides: true,
    dependencies: true,
    devDependencies: true,
    peerDependencies: true,
    optionalDependencies: true,
  },
  packageMode: {
    '@duckdbfan/drizzle-duckdb': 'next',
    '@orpc/*': 'minor',
    '@types/node': 'minor',
    'drizzle-kit': 'minor',
    'drizzle-orm': 'minor',
    node: 'minor',
    pnpm: 'minor',
  },
})
