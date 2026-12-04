import process from 'node:process'
export interface BrowserEnv {
  baseUrl: string
  adminEmail: string
  adminPassword: string

  postSlug: string
}

export const DEFAULT_POST_SLUG = 'browser-journey-post'

export function browserEnv(): BrowserEnv {
  const { KOBATO_BROWSER_BASE_URL, KOBATO_BROWSER_ADMIN_EMAIL, KOBATO_BROWSER_ADMIN_PASSWORD } = process.env
  if (!KOBATO_BROWSER_BASE_URL || !KOBATO_BROWSER_ADMIN_EMAIL || !KOBATO_BROWSER_ADMIN_PASSWORD) {
    throw new Error(
      'KOBATO_BROWSER_* env vars are not set — run the suite via `pnpm run test:browser` / `pnpm run dist:browser`, ' +
        'or point KOBATO_BROWSER_BASE_URL at the sayaka origin (the one listener a browser needs) plus KOBATO_BROWSER_ADMIN_EMAIL/PASSWORD.',
    )
  }
  return {
    baseUrl: KOBATO_BROWSER_BASE_URL.replace(/\/+$/, ''),
    adminEmail: KOBATO_BROWSER_ADMIN_EMAIL,
    adminPassword: KOBATO_BROWSER_ADMIN_PASSWORD,
    postSlug: process.env.KOBATO_BROWSER_POST_SLUG ?? DEFAULT_POST_SLUG,
  }
}
