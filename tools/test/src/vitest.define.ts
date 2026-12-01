import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function recordField(record: Record<string, unknown>, key: string): Record<string, unknown> {
  const value = record[key]
  if (!isRecord(value)) {
    throw new Error(`The "${key}" field of apps/kobato/package.json is not a JSON record`)
  }
  return value
}

const pkg: unknown = require('../../../apps/kobato/package.json')
if (!isRecord(pkg)) {
  throw new Error('apps/kobato/package.json did not parse into a JSON record')
}

export const testDefine = {
  __APP_NAME__: JSON.stringify(pkg.name),
  __APP_VERSION__: JSON.stringify(pkg.version),
  __APP_DESCRIPTION__: JSON.stringify(pkg.description),
  __APP_AUTHOR_NAME__: JSON.stringify(recordField(pkg, 'author').name),
  __APP_HOMEPAGE__: JSON.stringify(pkg.homepage),
  __APP_REPOSITORY__: JSON.stringify(recordField(pkg, 'repository').url),
}
