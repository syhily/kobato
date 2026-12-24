import { importsOf, isHoistedImport } from '@tests/arch/repo-imports'
import { resolveImport } from '@tests/arch/workspace-specifier'
import { describe, expect, it } from 'vitest'

const BINDING_LOCATOR_PATH = 'packages/server/src/infra/distribution/native-require.ts'
const NATIVE_WRAPPERS = ['sharp', '@napi-rs/canvas', '@duckdb/node-api'] as const

const COMPOSITION_ENTRIES = [
  'packages/server/src/bootstrap/start-kobato.ts',
  'apps/kobato/src/cli.ts',
  'packages/server/src/infra/image/process-worker.ts',
] as const

describe('contract: native binding load order', () => {
  it('every composition entry installs the binding locator before any native wrapper can load', () => {
    for (const file of COMPOSITION_ENTRIES) {
      const runtimeImports = importsOf(file).filter((occurrence) => occurrence.value && isHoistedImport(occurrence))
      const locatorIndex = runtimeImports.findIndex(
        (occurrence) => resolveImport(file, occurrence.specifier) === BINDING_LOCATOR_PATH,
      )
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
