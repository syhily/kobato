import { APP_DIRS, RELEASE_APPS } from '@kobato/pack/dist/paths'
import { fail, writeLine } from '@kobato/pack/instance/process'
import { appDefines, readAppPackage } from '@kobato/pack/vite/app-metadata'
import { NATIVE_BINDING_SPECIFIERS } from '@kobato/server/infra/distribution/native-bindings'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { dirname, join, resolve } from 'node:path'

const builtins = new Set([...builtinModules, ...builtinModules.map((name) => `node:${name}`)])
const nativeBindingSpecifiers = new Set<string>(NATIVE_BINDING_SPECIFIERS)

type ReleaseApp = (typeof RELEASE_APPS)[number]

export const ALLOWED_EXTERNAL_SPECIFIERS = {
  kobato: ['@aws-sdk/signature-v4a', '@aws-sdk/signature-v4-crt'],
  sayaka: ['@napi-rs/canvas'],
} as const

export const FORBIDDEN_BROWSER_TELEMETRY_MARKERS = ['@openobserve/'] as const

const BUILD_GLOBAL_PATTERN = /\b__(?:APP|SEA)_[A-Z0-9_]*__\b/g
const KNOWN_NON_IMPORT_SPECIFIER_LITERALS = new Set(['./MyComponent', '%s'])

function isAllowedSpecifier(specifier: string, allowedExternalSpecifiers: readonly string[]): boolean {
  return (
    builtins.has(specifier) ||
    specifier.startsWith('node:') ||
    allowedExternalSpecifiers.includes(specifier) ||
    nativeBindingSpecifiers.has(specifier)
  )
}

export interface ScanContext {
  definedGlobals: readonly string[]
  allowedExternalSpecifiers: readonly string[]
  relativeExists?: (specifier: string) => boolean
}

function relativeIsShipped(specifier: string, context: ScanContext): boolean {
  return context.relativeExists === undefined ? false : context.relativeExists(specifier)
}

function executableLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('*') && !line.startsWith('//') && !line.startsWith('/*'))
}

export function definedGlobals(app: ReleaseApp): string[] {
  return Object.keys(appDefines(readAppPackage(APP_DIRS[app])))
}

export function scanReleaseJs(text: string, context: ScanContext): string[] {
  const errors: string[] = []
  if (text.includes('import.meta.env')) {
    errors.push('import.meta.env remains in the bundle')
  }
  for (const marker of FORBIDDEN_BROWSER_TELEMETRY_MARKERS) {
    if (text.includes(marker)) {
      errors.push(`browser-only RUM SDK remains in a server bundle: ${marker}`)
    }
  }
  const undefinedGlobals = new Set<string>()
  for (const line of executableLines(text)) {
    const specifiers = [
      ...line.matchAll(/__require\(\s*["']([^"']+)["']\s*\)/g),
      ...line.matchAll(/(?<![.\w])require\(\s*["']([^"']+)["']\s*\)/g),
      ...line.matchAll(/(?<![.\w])import\(\s*["']([^"']+)["']\s*\)/g),
    ].map((match) => match[1]!)
    for (const specifier of specifiers) {
      if (KNOWN_NON_IMPORT_SPECIFIER_LITERALS.has(specifier)) {
        continue
      }
      if (specifier.startsWith('.') || specifier.startsWith('/')) {
        if (relativeIsShipped(specifier, context) || nativeBindingSpecifiers.has(specifier)) {
          continue
        }
        errors.push(`relative runtime import does not resolve to a shipped file: ${specifier}`)
        continue
      }
      if (!isAllowedSpecifier(specifier, context.allowedExternalSpecifiers)) {
        errors.push(`external runtime import remains: ${specifier}`)
      }
    }

    if (line.startsWith('import ') || /^export\s+\*\s+from/.test(line)) {
      for (const match of line.matchAll(/\bfrom\s+["']([^"']+)["']/g)) {
        const specifier = match[1]!
        if (KNOWN_NON_IMPORT_SPECIFIER_LITERALS.has(specifier)) {
          continue
        }
        if (specifier.startsWith('.') || specifier.startsWith('/')) {
          if (relativeIsShipped(specifier, context) || nativeBindingSpecifiers.has(specifier)) {
            continue
          }
          errors.push(`relative import does not resolve to a shipped file: ${specifier}`)
          continue
        }
        if (!isAllowedSpecifier(specifier, context.allowedExternalSpecifiers)) {
          errors.push(`external import remains: ${specifier}`)
        }
      }
    }

    for (const match of line.matchAll(BUILD_GLOBAL_PATTERN)) {
      if (!context.definedGlobals.includes(match[0])) {
        undefinedGlobals.add(match[0])
      }
    }
  }
  for (const identifier of undefinedGlobals) {
    errors.push(`undefined build-time global remains: ${identifier} (not in the bundle's define table)`)
  }
  return errors
}

function listJsFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...listJsFiles(full))
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      files.push(full)
    }
  }
  return files.sort()
}

export function checkReleaseServer(app: ReleaseApp, serverDir: string): void {
  const base = {
    definedGlobals: definedGlobals(app),
    allowedExternalSpecifiers: ALLOWED_EXTERNAL_SPECIFIERS[app],
  }
  let failed = false
  for (const file of listJsFiles(serverDir)) {
    const context: ScanContext = {
      ...base,
      relativeExists: (specifier) => existsSync(resolve(dirname(file), specifier)),
    }
    const errors = scanReleaseJs(readFileSync(file, 'utf-8'), context)
    if (errors.length === 0) {
      continue
    }
    failed = true
    writeLine(`  release check failed for ${app} (${file}):`)
    for (const error of errors) {
      writeLine(`  - ${error}`)
    }
  }
  if (failed) {
    fail(`release check failed for ${app}`)
  }
}
