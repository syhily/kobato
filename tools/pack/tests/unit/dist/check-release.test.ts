import { ALLOWED_EXTERNAL_SPECIFIERS, definedGlobals, scanReleaseJs } from '@kobato/pack/dist/check-release'
import { describe, expect, it } from 'vitest'

const context = {
  definedGlobals: ['__APP_VERSION__', '__APP_NAME__'],
  allowedExternalSpecifiers: ALLOWED_EXTERNAL_SPECIFIERS.kobato,
}

describe('dist/check-release — scanReleaseJs', () => {
  it('accepts builtins, the allowed externals, native binding specifiers, shipped relative chunks, and defined globals', () => {
    const text = [
      "import { readFile } from 'node:fs/promises';",
      "require('@aws-sdk/signature-v4a');",
      "require('@img/sharp-darwin-x64/sharp.node');",
      "const canvas = __require('@napi-rs/canvas-darwin-x64');",
      "__require('./skia.linux-x64-gnu.node');",
      "await import('./assets/shiki-lang.js');",
      'console.log(__APP_VERSION__, __APP_NAME__);',
      "export * from './index.js';",
    ].join('\n')
    expect(
      scanReleaseJs(text, {
        ...context,
        relativeExists: (specifier) => specifier === './assets/shiki-lang.js' || specifier === './index.js',
      }),
    ).toEqual([])
  })

  it('rejects relative imports that do not resolve to a shipped file', () => {
    const errors = scanReleaseJs("await import('./assets/missing.js');", {
      ...context,
      relativeExists: () => false,
    })
    expect(errors).toEqual(['relative runtime import does not resolve to a shipped file: ./assets/missing.js'])
    expect(scanReleaseJs("import x from './xhr-sync-worker.js';", { ...context, relativeExists: () => false })).toEqual(
      ['relative import does not resolve to a shipped file: ./xhr-sync-worker.js'],
    )
  })

  it('rejects bare specifiers outside the allowlist, browser telemetry, import.meta.env, and undefined globals', () => {
    const text = [
      "const pg = require('pg');",
      "const sharp = require('sharp');",
      "const sdk = __require('@orpc/server');",
      "import('@openobserve/browser-rum-slim');",
      'if (import.meta.env.DEV) {}',
      'console.log(__SEA_APP_VERSION__);',
    ].join('\n')
    const errors = scanReleaseJs(text, { ...context, relativeExists: () => false })
    expect(errors).toEqual(
      expect.arrayContaining([
        'external runtime import remains: pg',
        'external runtime import remains: sharp',
        'external runtime import remains: @orpc/server',
        'browser-only RUM SDK remains in a server bundle: @openobserve/',
        'import.meta.env remains in the bundle',
        "undefined build-time global remains: __SEA_APP_VERSION__ (not in the bundle's define table)",
      ]),
    )
  })

  it('keeps the known string literals that merely look like imports allowed', () => {
    const text = [
      "import('./MyComponent');",
      "require('@aws-sdk/signature-v4a');",
      'debug("processing %s module require(\'%s\'): %s", core, id, filename);',
    ].join('\n')
    expect(scanReleaseJs(text, { ...context, relativeExists: () => false })).toEqual([])
  })

  it('derives the define table from the app manifests', () => {
    expect(definedGlobals('kobato')).toEqual([
      '__APP_NAME__',
      '__APP_VERSION__',
      '__APP_DESCRIPTION__',
      '__APP_AUTHOR_NAME__',
      '__APP_HOMEPAGE__',
      '__APP_REPOSITORY__',
    ])
    expect(definedGlobals('sayaka')).toContain('__APP_NAME__')
    expect(ALLOWED_EXTERNAL_SPECIFIERS.kobato).toEqual(['@aws-sdk/signature-v4a', '@aws-sdk/signature-v4-crt'])
    expect(ALLOWED_EXTERNAL_SPECIFIERS.sayaka).toEqual(['@napi-rs/canvas'])
  })
})
