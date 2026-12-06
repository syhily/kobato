import type { SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { accessSync, constants, statSync } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'

export const HEADLESS_CHROME_ENV = 'KOBATO_SMOKE_CHROME'

const CHROME_CANDIDATES: Readonly<Record<string, readonly string[]>> = {
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
  linux: [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
  ],
  win32: [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ],
}

function isExecutableFile(path: string): boolean {
  try {
    if (!statSync(path).isFile()) {
      return false
    }
    accessSync(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}

export function headlessChrome(): string | null {
  const { KOBATO_SMOKE_CHROME } = process.env
  return resolveHeadlessChrome(KOBATO_SMOKE_CHROME, process.platform)
}

export function resolveHeadlessChrome(override: string | undefined, platform: NodeJS.Platform): string | null {
  const candidates = override !== undefined && override !== '' ? [override] : (CHROME_CANDIDATES[platform] ?? [])
  return candidates.find(isExecutableFile) ?? null
}

export function describeHeadlessChrome(chrome: string | null): string {
  return chrome === null
    ? `none found — install Google Chrome or set ${HEADLESS_CHROME_ENV} to a Chrome/Chromium executable`
    : chrome
}

export interface CookieJar {
  header(): string | undefined
  store(res: Response): void
}

export function createCookieJar(): CookieJar {
  const cookies = new Map<string, string>()
  return {
    header() {
      if (cookies.size === 0) {
        return undefined
      }
      return [...cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ')
    },
    store(res: Response) {
      for (const setCookie of res.headers.getSetCookie()) {
        const pair = setCookie.split(';')[0] ?? ''
        const eq = pair.indexOf('=')
        if (eq > 0) {
          cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
        }
      }
    },
  }
}

export async function postRpc(
  origin: string,
  path: string,
  headers: Record<string, string> = {},
  input: unknown = {},
): Promise<Response> {
  return fetch(`${origin}/rpc${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ json: input }),
    signal: AbortSignal.timeout(10_000),
  })
}

export interface CspNoncePair {
  headerNonce: string | null
  scriptNonces: string[]
}

export function extractCspNonces(csp: string | null, body: string): CspNoncePair {
  return {
    headerNonce: /'nonce-([^']+)'/.exec(csp ?? '')?.[1] ?? null,
    scriptNonces: [...body.matchAll(/<script[^>]*\snonce="([^"]+)"/g)].map((match) => match[1]),
  }
}

export function extractAssetUrls(body: string, assetPattern: RegExp): string[] {
  return [...new Set([...body.matchAll(assetPattern)].map((match) => match[1]!))]
}

export function bootstrapCsrfToken(envelope: unknown): string | null {
  return isRecord(envelope) && isRecord(envelope.json) && typeof envelope.json.csrfToken === 'string'
    ? envelope.json.csrfToken
    : null
}

export function stripCsrfTokens(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripCsrfTokens)
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== 'csrfToken')
        .map(([key, entry]) => [key, stripCsrfTokens(entry)]),
    )
  }
  return value
}

export function strongEtag(value: string): string {
  return value.startsWith('W/') ? value.slice(2) : value
}

export async function dumpDom(ctx: SmokeContext, origin: string, path: string, chrome: string): Promise<string> {
  const profile = join(ctx.dirs.root, `chrome-${randomBytes(4).toString('hex')}`)
  await mkdir(profile, { recursive: true })
  try {
    return await new Promise<string>((resolve, reject) => {
      const child = spawn(
        chrome,
        [
          '--headless=new',
          '--disable-gpu',
          '--no-first-run',
          '--no-default-browser-check',
          `--user-data-dir=${profile}`,
          '--virtual-time-budget=15000',
          '--dump-dom',
          `${origin}${path}`,
        ],
        { detached: true, stdio: ['ignore', 'pipe', 'ignore'] },
      )
      ctx.chrome = child
      let out = ''
      const timer = setTimeout(() => {
        if (child.pid !== undefined) {
          try {
            process.kill(-child.pid, 'SIGKILL')
          } catch {}
        }
        reject(new Error(`headless Chrome timed out after 60s for ${origin}${path}`))
      }, 60_000)
      child.stdout?.on('data', (chunk) => {
        out += chunk
        if (out.length > 32 * 1024 * 1024) {
          clearTimeout(timer)
          if (child.pid !== undefined) {
            try {
              process.kill(-child.pid, 'SIGKILL')
            } catch {}
          }
          reject(new Error(`headless Chrome output exceeded 32 MiB for ${origin}${path}`))
        }
      })
      child.on('error', (error) => {
        clearTimeout(timer)
        reject(error)
      })
      child.on('close', () => {
        clearTimeout(timer)
        resolve(out)
      })
    })
  } finally {
    ctx.chrome = null
    await rm(profile, { recursive: true, force: true }).catch(() => undefined)
  }
}

export function assertHydratedSigninForm(dom: string, label: string): string {
  if (!/<html[^>]* lang=/.test(dom)) {
    throw new Error(`${label}: no <html lang=…> element in the dumped DOM`)
  }
  if (dom.includes('animate-pulse')) {
    throw new Error(`${label}: the hydrate fallback splash is still rendered`)
  }
  if (!dom.includes('name="csrf_token"')) {
    throw new Error(`${label}: no hidden csrf_token input — the SPA did not hydrate into the login form`)
  }
  if (!dom.includes('type="submit"')) {
    throw new Error(`${label}: no submit button in the login form`)
  }
  return 'lang element, hydrated login form (csrf_token input + submit), no fallback'
}

export function assertHydratedSetupForm(dom: string, label: string): string {
  if (!/<html[^>]* lang=/.test(dom)) {
    throw new Error(`${label}: no <html lang=…> element in the dumped DOM`)
  }
  if (dom.includes('animate-pulse')) {
    throw new Error(`${label}: the hydrate fallback splash is still rendered`)
  }
  if (!dom.includes('name="setup_token"')) {
    throw new Error(`${label}: no setup_token input — the SPA did not hydrate into the setup-token form`)
  }
  if (!dom.includes('name="csrf_token"')) {
    throw new Error(`${label}: no hidden csrf_token input in the setup-token form`)
  }
  if (!dom.includes('type="submit"')) {
    throw new Error(`${label}: no submit button in the setup form`)
  }
  if (dom.includes('name="password"')) {
    throw new Error(`${label}: ended on the login form instead of the setup-token form`)
  }
  return 'lang element, hydrated setup-token form (setup_token + csrf_token inputs + submit), no fallback'
}
