import { expect, test } from '@kobato/pack/instance/browser/fixtures'
import { waitForHydration } from '@kobato/pack/instance/browser/journey'
import {
  COMPLETION_URL_PART,
  PATTERN_FILE_NAME,
  TUS_URL_PART,
  UI,
  expectUploadSuccess,
  expireOgRecord,
  ogLiveRegion,
  ogPendingRows,
  ogRow,
  openUploadSurface,
  pauseMidTransfer,
  progressPercent,
  resetUploadSurface,
  resetUploadThrottling,
  selectOgPattern,
  signInThroughForm,
  throttleUploadThroughput,
  trackRequests,
  unblockCanvasCompletion,
  blockCanvasCompletion,
  writePatternFile,
} from '@kobato/pack/instance/browser/resumable-upload-helpers'
import { browserEnv } from '@kobato/pack/instance/client/browser-env'

const MODERATE_THROUGHPUT = 1_572_864

test.describe('resumable upload', () => {
  test.describe.configure({ mode: 'serial' })

  test.beforeEach(async ({ settingsApi }) => {
    await settingsApi.resetGeneral()
  })

  test.afterEach(async () => {
    await resetUploadThrottling()
  })

  test('uploads a canvas font through throttled networking and settles on success', async ({ adminPage: page }) => {
    const patternPath = await writePatternFile(test.info(), 16)
    await resetUploadSurface(page)
    const uploads = trackRequests(page)
    await throttleUploadThroughput(page.context(), page, 2 * 1024 * 1024)
    try {
      await selectOgPattern(page, patternPath)
      await expect(ogRow(page).locator('progress')).toHaveAttribute('aria-label', PATTERN_FILE_NAME)
      await expect.poll(() => progressPercent(page), { timeout: 30_000 }).toBeGreaterThan(0)
      const observed = await progressPercent(page)
      await expect.poll(() => progressPercent(page), { timeout: 30_000 }).toBeGreaterThan(observed)
      await expectUploadSuccess(page)
    } finally {
      await resetUploadThrottling()
    }
    expect(uploads.count(TUS_URL_PART, 'PATCH')).toBeGreaterThanOrEqual(2)
    expect(uploads.count(COMPLETION_URL_PART, 'POST')).toBe(1)
  })

  test('pauses a canvas font upload mid-transfer and resumes it to success', async ({ adminPage: page }) => {
    const patternPath = await writePatternFile(test.info(), 16)
    await resetUploadSurface(page)
    const uploads = trackRequests(page)
    await throttleUploadThroughput(page.context(), page, MODERATE_THROUGHPUT)
    try {
      await selectOgPattern(page, patternPath)
      await pauseMidTransfer(page, 63)
      await ogRow(page).getByRole('button', { name: UI.resume, exact: true }).click()
      await expectUploadSuccess(page)
    } finally {
      await resetUploadThrottling()
    }
    expect(uploads.count(TUS_URL_PART, 'PATCH')).toBeGreaterThanOrEqual(2)
    expect(uploads.count(COMPLETION_URL_PART, 'POST')).toBe(1)
  })

  test('cancels a canvas font upload mid-transfer without running the completion', async ({ adminPage: page }) => {
    const patternPath = await writePatternFile(test.info(), 16)
    await resetUploadSurface(page)
    const uploads = trackRequests(page)
    await throttleUploadThroughput(page.context(), page, MODERATE_THROUGHPUT)
    try {
      await selectOgPattern(page, patternPath)
      await expect.poll(() => progressPercent(page), { timeout: 60_000 }).toBeGreaterThan(3)
      await ogRow(page).getByRole('button', { name: UI.cancel, exact: true }).click()
      await expect(ogLiveRegion(page)).toHaveText(UI.cancelled)
    } finally {
      await resetUploadThrottling()
    }
    await expect(ogPendingRows(page)).toHaveCount(0)
    expect(uploads.count(COMPLETION_URL_PART, 'POST')).toBe(0)
  })

  test('discards an expired resume record on read after a reload', async ({ adminPage: page }) => {
    const patternPath = await writePatternFile(test.info(), 16)
    await resetUploadSurface(page)
    const uploads = trackRequests(page)
    await throttleUploadThroughput(page.context(), page, MODERATE_THROUGHPUT)
    try {
      await selectOgPattern(page, patternPath)
      await pauseMidTransfer(page, 5)
      const originalExpiry = await expireOgRecord(page)
      expect(Date.parse(originalExpiry)).toBeGreaterThan(Date.now())
    } finally {
      await resetUploadThrottling()
    }
    uploads.clear()
    await page.reload()
    await waitForHydration(page, '#fonts-og-family')
    await expect(ogPendingRows(page)).toHaveCount(0)
    await expect(ogLiveRegion(page)).toHaveCount(0)
    expect(uploads.count(TUS_URL_PART)).toBe(0)
  })

  test('resumes a canvas font upload only after reselecting the same file after a reload', async ({
    adminPage: page,
  }) => {
    const patternPath = await writePatternFile(test.info(), 16)
    await resetUploadSurface(page)
    const uploads = trackRequests(page)
    await throttleUploadThroughput(page.context(), page, MODERATE_THROUGHPUT)
    try {
      await selectOgPattern(page, patternPath)
      await pauseMidTransfer(page, 63)
      uploads.clear()
    } finally {
      await resetUploadThrottling()
    }
    await page.reload()
    await waitForHydration(page, '#fonts-og-family')
    const pending = ogPendingRows(page)
    await expect(pending).toHaveCount(1)
    await expect(pending).toContainText(PATTERN_FILE_NAME)
    expect(uploads.count(TUS_URL_PART)).toBe(0)
    await selectOgPattern(page, patternPath)
    await expectUploadSuccess(page)
    expect(uploads.count(TUS_URL_PART, 'PATCH')).toBeGreaterThanOrEqual(1)
    expect(uploads.count(COMPLETION_URL_PART, 'POST')).toBe(1)
  })

  test('retries completion only for an already-complete upload after a reload', async ({ adminPage: page }) => {
    const patternPath = await writePatternFile(test.info(), 16)
    await resetUploadSurface(page)
    const uploads = trackRequests(page)
    await blockCanvasCompletion(page)
    try {
      await selectOgPattern(page, patternPath)
      await expect(ogLiveRegion(page)).toContainText(UI.failed, { timeout: 30_000 })
      await expect(ogRow(page).getByText(UI.reselectHint)).toBeVisible()
      await expect(ogRow(page).getByRole('button', { name: UI.retry, exact: true })).toBeVisible()
      expect(uploads.count(TUS_URL_PART, 'HEAD')).toBeGreaterThanOrEqual(2)
    } finally {
      await unblockCanvasCompletion(page)
    }
    uploads.clear()
    await page.reload()
    await waitForHydration(page, '#fonts-og-family')
    const pending = ogPendingRows(page)
    await expect(pending).toHaveCount(1)
    await expect(pending).toContainText(PATTERN_FILE_NAME)
    await expect(pending).toContainText('100%')
    await selectOgPattern(page, patternPath)
    await expectUploadSuccess(page)
    expect(uploads.count(TUS_URL_PART, 'PATCH')).toBe(0)
    expect(uploads.count(COMPLETION_URL_PART, 'POST')).toBe(1)
  })

  test('resumes a canvas font upload after a full-page sign-out and a real sign-in', async ({ browser, authState }) => {
    const patternPath = await writePatternFile(test.info(), 16)
    const context = await browser.newContext({ storageState: authState })
    const page = await context.newPage()
    const uploads = trackRequests(page)
    try {
      await resetUploadSurface(page)
      await throttleUploadThroughput(context, page, MODERATE_THROUGHPUT)
      try {
        await selectOgPattern(page, patternPath)
        await pauseMidTransfer(page, 63)
      } finally {
        await resetUploadThrottling()
      }
      await context.clearCookies()
      await page.getByRole('button', { name: UI.resume, exact: true }).click()
      await expect(ogLiveRegion(page)).toContainText(UI.failed, { timeout: 30_000 })
      await expect(ogRow(page).getByText(UI.reselectHint)).toBeVisible()
      await signInThroughForm(page, browserEnv())
      await openUploadSurface(page)
      const pending = ogPendingRows(page)
      await expect(pending).toHaveCount(1)
      await expect(pending).toContainText(PATTERN_FILE_NAME)
      await selectOgPattern(page, patternPath)
      await expectUploadSuccess(page)
      expect(uploads.count(TUS_URL_PART, 'PATCH')).toBeGreaterThanOrEqual(2)
      expect(uploads.count(COMPLETION_URL_PART, 'POST')).toBe(1)
    } finally {
      await context.close()
    }
  })

  test('restarts a stalled upload through the watchdog and completes after throughput recovers', async ({
    adminPage: page,
  }) => {
    test.setTimeout(240_000)
    const patternPath = await writePatternFile(test.info(), 20)
    await resetUploadSurface(page)
    const uploads = trackRequests(page)
    await throttleUploadThroughput(page.context(), page, MODERATE_THROUGHPUT)
    try {
      await selectOgPattern(page, patternPath)
      await pauseMidTransfer(page, 63)
      await throttleUploadThroughput(page.context(), page, 10)
      const resumedAt = Date.now()
      await ogRow(page).getByRole('button', { name: UI.resume, exact: true }).click()
      await expect
        .poll(() => uploads.count(TUS_URL_PART, 'PATCH'), { timeout: 30_000, intervals: [500] })
        .toBeGreaterThan(2)
      await expect
        .poll(() => uploads.count(TUS_URL_PART, 'PATCH'), { timeout: 150_000, intervals: [2_000] })
        .toBeGreaterThan(3)
      expect(Date.now() - resumedAt).toBeGreaterThan(60_000)
      await expect(ogLiveRegion(page)).toHaveText(UI.uploading)
    } finally {
      await resetUploadThrottling()
    }
    await expectUploadSuccess(page, 120_000)
    expect(uploads.count(TUS_URL_PART, 'PATCH')).toBeGreaterThanOrEqual(4)
    expect(uploads.count(COMPLETION_URL_PART, 'POST')).toBe(1)
  })
})
