import process from 'node:process'

export interface E2eEnv {
  baseUrl: string
  publicBaseUrl: string
  adminEmail: string
  adminPassword: string
}

export function e2eEnv(): E2eEnv {
  const { KOBATO_E2E_BASE_URL, KOBATO_E2E_PUBLIC_URL, KOBATO_E2E_ADMIN_EMAIL, KOBATO_E2E_ADMIN_PASSWORD } = process.env
  if (!KOBATO_E2E_BASE_URL || !KOBATO_E2E_PUBLIC_URL || !KOBATO_E2E_ADMIN_EMAIL || !KOBATO_E2E_ADMIN_PASSWORD) {
    throw new Error(
      'KOBATO_E2E_* env vars are not set — run the suite via pnpm run dist:e2e (KOBATO_E2E_BASE_URL is the kobato origin, KOBATO_E2E_PUBLIC_URL the sayaka origin)',
    )
  }
  return {
    baseUrl: KOBATO_E2E_BASE_URL,
    publicBaseUrl: KOBATO_E2E_PUBLIC_URL,
    adminEmail: KOBATO_E2E_ADMIN_EMAIL,
    adminPassword: KOBATO_E2E_ADMIN_PASSWORD,
  }
}
