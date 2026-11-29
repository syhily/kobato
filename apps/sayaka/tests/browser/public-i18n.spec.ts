import { expect, test } from '@kobato/pack/instance/browser/fixtures'
import { collectConsoleIssues } from '@kobato/pack/instance/browser/journey'
import { browserEnv } from '@kobato/pack/instance/client/browser-env'

const env = browserEnv()

test.beforeEach(async ({ settingsApi }) => {
  await settingsApi.resetGeneral()
})

test('the public comment editor renders its chrome in the document locale', async ({ adminPage: page }) => {
  const issues = collectConsoleIssues(page)
  await page.goto(`/posts/${env.postSlug}`)

  const editor = page.locator('[data-comment-editor]').first()
  await expect(editor).toBeVisible({ timeout: 30_000 })
  await expect(editor).toHaveAttribute('aria-label', '评论内容')
  await expect(page.getByRole('button', { name: '加粗' }).first()).toBeVisible()
  await expect(page.getByRole('tab', { name: '编写' }).first()).toBeVisible()
  await expect(page.getByRole('tab', { name: '预览' }).first()).toBeVisible()

  expect(issues.hydration).toEqual([])
})

test('contentLanguage ar stamps lang and dir=auto on the body only', async ({ adminPage: page }) => {
  const issues = collectConsoleIssues(page)
  await page.goto(`/posts/${env.postSlug}`)

  const body = page.locator('.post-content').first()
  await expect(body).toBeVisible()
  await expect(body).toHaveAttribute('lang', 'ar')
  await expect(body).toHaveAttribute('dir', 'auto')

  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await expect(page.locator('html')).not.toHaveAttribute('dir', 'rtl')

  const skipLink = page.getByText('跳转到主要内容', { exact: false }).first()
  await expect(skipLink).toBeVisible()
  await expect(skipLink).not.toHaveAttribute('lang', 'ar')

  expect(issues.hydration).toEqual([])
})
