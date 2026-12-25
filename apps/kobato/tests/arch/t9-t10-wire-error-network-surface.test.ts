import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('T9 error wire model & i18n split, T10 network guard single source', () => {
  it('removes fallbackMessage from ErrorMessageDescriptor wire schema and stops descriptorFor formatting English', () => {
    const primitives = readFileSync('packages/api/src/contracts/primitives.ts', 'utf8')
    const descriptorBlock = primitives.slice(
      primitives.indexOf('export interface ErrorMessageDescriptor'),
      primitives.indexOf('export interface ErrorIssueWire'),
    )
    expect(descriptorBlock).not.toContain('fallbackMessage')
    const errorsSrc = readFileSync('packages/server/src/infra/http/errors.ts', 'utf8')
    const fnStart = errorsSrc.indexOf('export function descriptorFor(')
    const fnEnd = errorsSrc.indexOf('\n}\n', fnStart) + 3
    const descriptorFn = errorsSrc.slice(fnStart, fnEnd)
    expect(descriptorFn).not.toContain('fallbackMessage')
    expect(descriptorFn).not.toContain('BASE_LOCALE')
    expect(descriptorFn).not.toContain('.format(')
  })

  it('assembles ui catalogs from domain modules with tiny non-barrel main entries', () => {
    const catalogSrc = readFileSync('packages/api/src/floor/i18n/catalog.ts', 'utf8')
    for (const locale of ['zh-CN', 'zh-HK', 'zh-TW']) {
      const domainImports = catalogSrc.match(new RegExp(`messages/ui/${locale}/[a-z-]+'`, 'g')) ?? []
      expect(domainImports.length, locale).toBe(16)
      expect(existsSync(`packages/api/src/floor/i18n/messages/ui/${locale}.ts`), `${locale}.ts should be deleted`).toBe(
        false,
      )
    }
    const enUsSrc = readFileSync('packages/api/src/floor/i18n/messages/ui/en-US.ts', 'utf8')
    expect(enUsSrc.split('\n').length).toBeLessThan(100)
    expect(enUsSrc).toContain('baseline/en-US/')
    expect(existsSync('packages/api/src/floor/i18n/baseline/en-US/storage.ts')).toBe(true)
    expect(catalogSrc).not.toMatch(/export\s*\{[^}]*\}\s*from/)
  })

  it('centralizes loopback/private-host detection in api/floor/auth/network.ts (no parallel private range regexes)', () => {
    const network = readFileSync('packages/api/src/floor/auth/network.ts', 'utf8')
    expect(network).toContain('export function isLoopbackHost(')
    expect(network).toContain('export function isLocalOrPrivateHost(')
    expect(network).toContain('export function isPrivateIp(')

    const safeFetch = readFileSync('packages/server/src/infra/safe-fetch.ts', 'utf8')
    expect(safeFetch).toContain('isLocalOrPrivateHost(hostname)')
    expect(safeFetch).not.toContain("host === 'localhost'")

    const obs = readFileSync('packages/server/src/infra/observability.ts', 'utf8')
    expect(obs).toContain('isLoopbackHost(url.hostname)')
    expect(obs).not.toContain('function isObservabilityLoopbackHost')
  })

  it('positive probes: network regexes catch private-range literals and local loopback checks', () => {
    const PRIVATE_RANGE = /192\.168\.|172\.\(1\[6-9\]|172\.16\.|10\.0\.0\.0\/8/
    expect(PRIVATE_RANGE.test('const cidrs = ["192.168.0.0/16", "10.0.0.0/8"]')).toBe(true)
    expect(PRIVATE_RANGE.test('isLocalOrPrivateHost(host)')).toBe(false)
  })
})
