import type { BrowserEnv } from '@kobato/pack/instance/client/browser-env'
import type { BrowserContext, CDPSession, Locator, Page, TestInfo } from '@playwright/test'

import { parseStorageJson } from '@kobato/api/floor/utils/storage-json'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { waitForHydration } from '@kobato/pack/instance/browser/journey'
import { expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import z from 'zod'

export const OG_ROW_SELECTOR = '[data-slot="field"]:has(label[for="fonts-og-family"])'
export const TUS_URL_PART = '/rpc/tus/'
export const COMPLETION_URL_PART = '/rpc/admin/fonts/uploadCanvas'
export const PATTERN_FILE_NAME = 'kobato-resume-pattern.ttf'

export const UI = {
  pause: '暂停',
  resume: '继续',
  cancel: '取消',
  retry: '重试',
  uploading: '上传中…',
  paused: '已暂停',
  success: '上传完成',
  cancelled: '已取消',
  failed: '上传失败',
  reselectHint: '重新选择同一文件即可恢复中断的上传。',
  signInSubmit: '登陆',
} as const

const RECORD_KEY_PREFIX = 'kobato-upload:v1:record:'
const OG_RESUME_KEY = 'canvas-font:og'
const OG_HYDRATION_SELECTOR = '#fonts-og-family'
const COMPLETION_ROUTE = '**/rpc/admin/fonts/uploadCanvas'

export function ogRow(page: Page): Locator {
  return page.locator(OG_ROW_SELECTOR)
}

export function ogFileInput(page: Page): Locator {
  return ogRow(page).locator('input[type="file"]')
}

export function ogLiveRegion(page: Page): Locator {
  return ogRow(page).locator('[data-slot="upload-status-live"]')
}

export function ogPendingRows(page: Page): Locator {
  return ogRow(page).locator('[data-slot="upload-pending-row"]')
}

export async function progressPercent(page: Page): Promise<number> {
  return ogRow(page)
    .locator('progress')
    .evaluate((element) => {
      return element instanceof HTMLProgressElement ? element.value : -1
    })
}

function patternBytes(mib: number): Buffer {
  const block = Buffer.alloc(64 * 1024)
  for (let index = 0; index < block.length; index += 1) {
    block[index] = index % 256
  }
  const bytes = Buffer.alloc(mib * 1024 * 1024)
  for (let offset = 0; offset < bytes.length; offset += block.length) {
    block.copy(bytes, offset)
  }
  return bytes
}

export async function writePatternFile(testInfo: TestInfo, mib: number): Promise<string> {
  const directory = testInfo.outputPath('resumable-fixtures')
  await mkdir(directory, { recursive: true })
  const path = join(directory, PATTERN_FILE_NAME)
  await writeFile(path, patternBytes(mib))
  return path
}

export interface TrackedRequest {
  method: string
  url: string
}

export interface RequestRecorder {
  count(urlPart: string, method?: string): number
  clear(): void
}

export function trackRequests(page: Page): RequestRecorder {
  const requests: TrackedRequest[] = []
  page.on('request', (request) => {
    requests.push({ method: request.method(), url: request.url() })
  })
  return {
    count(urlPart: string, method?: string) {
      return requests.filter(
        (request) => request.url.includes(urlPart) && (method === undefined || request.method === method),
      ).length
    },
    clear() {
      requests.length = 0
    },
  }
}

let activeThrottle: CDPSession | null = null

export async function throttleUploadThroughput(
  context: BrowserContext,
  page: Page,
  bytesPerSecond: number,
): Promise<void> {
  if (activeThrottle === null) {
    const session = await context.newCDPSession(page)
    await session.send('Network.enable')
    activeThrottle = session
  }
  await activeThrottle.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: bytesPerSecond,
  })
}

export async function resetUploadThrottling(): Promise<void> {
  const session = activeThrottle
  activeThrottle = null
  if (session !== null) {
    await session.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    })
    await session.detach().catch(() => undefined)
  }
}

export async function clearUploadRecords(page: Page): Promise<void> {
  await page.evaluate((prefix) => {
    const stale: string[] = []
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key?.startsWith(prefix) === true) {
        stale.push(key)
      }
    }
    for (const key of stale) {
      localStorage.removeItem(key)
    }
  }, RECORD_KEY_PREFIX)
}

export async function openUploadSurface(page: Page): Promise<void> {
  await page.goto('/admin/settings')
  await waitForHydration(page, OG_HYDRATION_SELECTOR)
}

export async function resetUploadSurface(page: Page): Promise<void> {
  await page.goto('/admin/settings')
  await clearUploadRecords(page)
  await page.reload()
  await waitForHydration(page, OG_HYDRATION_SELECTOR)
}

export async function selectOgPattern(page: Page, path: string): Promise<void> {
  await ogFileInput(page).setInputFiles(path)
}

export async function expectUploadSuccess(page: Page, timeout = 60_000): Promise<void> {
  await expect(ogLiveRegion(page)).toHaveText(UI.success, { timeout })
  await expect(ogRow(page).getByRole('button', { name: UI.pause, exact: true })).toHaveCount(0)
}

export async function pauseMidTransfer(page: Page, percentFloor: number): Promise<void> {
  await expect.poll(() => progressPercent(page), { timeout: 60_000 }).toBeGreaterThan(percentFloor)
  await ogRow(page).getByRole('button', { name: UI.pause, exact: true }).click()
  await expect(ogLiveRegion(page)).toHaveText(UI.paused)
}

const expiredTicketSchema = z.looseObject({
  scope: verbatimStringSchema,
  key: verbatimStringSchema,
  ticket: z.looseObject({ expiresAt: verbatimStringSchema }),
})

export async function expireOgRecord(page: Page): Promise<string> {
  const entries = await page.evaluate((prefix: string) => {
    const found: { key: string; raw: string }[] = []
    for (let index = 0; index < localStorage.length; index += 1) {
      const storageKey = localStorage.key(index)
      if (!storageKey?.startsWith(prefix)) {
        continue
      }
      const raw = localStorage.getItem(storageKey)
      if (raw !== null) {
        found.push({ key: storageKey, raw })
      }
    }
    return found
  }, RECORD_KEY_PREFIX)

  for (const entry of entries) {
    const parsed = parseStorageJson(entry.raw, expiredTicketSchema)
    if (parsed?.scope !== 'admin' || parsed.key !== OG_RESUME_KEY) {
      continue
    }
    const originalExpiry = parsed.ticket.expiresAt
    const nextTicket = { ...parsed.ticket, expiresAt: new Date(Date.now() - 120_000).toISOString() }
    await page.evaluate(
      ([storageKey, value]: string[]) => {
        localStorage.setItem(storageKey ?? '', value ?? '')
      },
      [entry.key, JSON.stringify({ ...parsed, ticket: nextTicket })],
    )
    return originalExpiry
  }
  throw new Error('no canvas-font:og resume record was found in localStorage')
}

export async function signInThroughForm(page: Page, env: BrowserEnv): Promise<void> {
  await page.goto('/admin/signin')
  await waitForHydration(page, '#identifyForm-email')
  await page.locator('#identifyForm-email').fill(env.adminEmail)
  await page.locator('#identifyForm').getByRole('button', { name: UI.signInSubmit }).click()
  await page.locator('#loginForm-password').fill(env.adminPassword)
  await page.locator('#loginForm').getByRole('button', { name: UI.signInSubmit }).click()
  await page.waitForURL(/\/admin\/?$/)
}

export async function blockCanvasCompletion(page: Page): Promise<void> {
  await page.route(COMPLETION_ROUTE, (route) => route.abort())
}

export async function unblockCanvasCompletion(page: Page): Promise<void> {
  await page.unroute(COMPLETION_ROUTE)
}
