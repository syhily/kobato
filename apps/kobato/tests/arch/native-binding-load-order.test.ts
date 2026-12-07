import { readSource } from '@tests/arch/repo-files'
import { importDeclarations, isHoistedImport } from '@tests/arch/repo-imports'
import { describe, expect, it } from 'vitest'

const BINDING_LOCATOR = 'infra/distribution/native-require'
const NATIVE_WRAPPERS = ['sharp', '@napi-rs/canvas', '@duckdb/node-api'] as const

const COMPOSITION_ENTRIES = [
  'packages/server/src/bootstrap/start-kobato.ts',
  'apps/kobato/src/cli.ts',
  'packages/server/src/infra/image/process-worker.ts',
] as const

describe('contract: native binding load order', () => {
  it('every composition entry installs the binding locator before any native wrapper can load', () => {
    for (const file of COMPOSITION_ENTRIES) {
      const runtimeImports = importDeclarations(readSource(file)).filter(
        (occurrence) => occurrence.value && isHoistedImport(occurrence),
      )
      const locatorIndex = runtimeImports.findIndex((occurrence) => occurrence.specifier.includes(BINDING_LOCATOR))
      expect(locatorIndex, `${file} must import the native binding locator`).toBeGreaterThanOrEqual(0)
      for (const wrapper of NATIVE_WRAPPERS) {
        const wrapperIndex = runtimeImports.findIndex(
          (occurrence) => occurrence.specifier === wrapper || occurrence.specifier.startsWith(`${wrapper}/`),
        )
        if (wrapperIndex !== -1) {
          expect(locatorIndex, `${file} imports ${wrapper} before the binding locator`).toBeLessThan(wrapperIndex)
        }
      }
    }
  })
})
