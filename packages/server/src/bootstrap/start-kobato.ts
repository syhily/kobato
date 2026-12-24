import '../infra/distribution/native-require'
import type { ServerType } from '@hono/node-server'
import type { Database } from '@kobato/db/sqlite/database'
import type { Hono } from 'hono'

import { installZodMessageIds } from '@kobato/api/contracts/zod-message-ids'

import type { Env } from '../http/hono-env'
import type { InstallGatePolicy } from '../http/middlewares/install-gate'

import { getSetupToken } from '../domains/auth/setup-token'
import { backfillCommentMarkdown } from '../domains/comments/services/backfill-markdown'
import { upgradeObservabilityProvisioningAtBoot } from '../domains/observability/provision'
import { syncObservabilityRetention } from '../domains/observability/retention'
import { syncObservabilityRuntime } from '../domains/observability/runtime-manager'
import { getInstallState } from '../domains/settings/install-gate'
import { updateBlogSettingsSection } from '../domains/settings/services/core'
import { hydrateBlogSettings, refreshBlogSettings } from '../domains/settings/services/hydrate'
import { migrateSecretsEncryption } from '../domains/settings/services/migrate-secrets'
import { runAllSectionChangeHandlers } from '../domains/settings/services/section-changes'
import { getBlogSettingsBundleSync } from '../floor/settings/snapshot'
import { createKobatoApp, type KobatoAppOptions, listenKobato } from '../http/kobato-app'
import { getProcessPool } from '../infra/image/process-pool'
import { startAllRegisteredJobs } from '../infra/job-registry'
import {
  configureRestart,
  installProcessLifecycleListeners,
  setHttpServer,
  setServerPhase,
  type RestartReplayStep,
} from '../infra/lifecycle'
import { getLogger, root } from '../infra/logger'
import { runBootSteps, type BootStep } from './boot-steps'
import { bootDatabase, getDb } from './db-lifecycle'
import '../domains/analytics/geoip/scheduler'
import '../domains/audit/services/scheduler'
import '../domains/auth/token-purge-scheduler'
import '../domains/backup/scheduler'
import '../domains/content/scheduled-publish'
import '../domains/webmentions/scheduler'
import '../infra/cache/kv-maintenance'
import '../infra/db/maintenance'
import '../infra/uploads/sweep'

installZodMessageIds()

export type KobatoListener = { mode: 'bind' } | { mode: 'host'; server: ServerType | null }

export interface StartKobatoOptions {
  listener: KobatoListener
  onListening?: (server: ServerType) => void
  mount?: KobatoAppOptions['mount']
  installGate?: InstallGatePolicy
  cookieExemptPrefixes?: readonly string[]
}

export const BOOT_STEPS: readonly BootStep[] = [
  {
    name: 'secrets-migration',
    once: true,
    run: (ctx) => migrateSecretsEncryption(ctx.db),
  },
  {
    name: 'settings-refresh',
    once: true,
    run: (ctx) => refreshBlogSettings(ctx.db),
  },
  {
    name: 'comment-backfill',
    once: true,
    run: (ctx) => {
      void backfillCommentMarkdown(ctx.db, getLogger('comments.backfill'))
    },
  },
  {
    name: 'settings-hydration',
    run: (ctx) => hydrateBlogSettings(ctx.db),
  },
  {
    name: 'render-warmup',
    run: loadContentRenderWarmup,
  },
  {
    name: 'observability-runtime',
    run: () => syncObservabilityRuntime(),
  },
  {
    name: 'observability-provisioning',
    run: (ctx) => {
      void upgradeObservabilityProvisioningAtBoot({
        site: getBlogSettingsBundleSync()?.observability?.observability ?? null,
        writeSettings: (patch) =>
          updateBlogSettingsSection(ctx.db, 'observability', { observability: patch }, null).then(() => undefined),
      })
    },
  },
  {
    name: 'observability-retention',
    run: () => {
      void syncObservabilityRetention()
    },
  },
  {
    name: 'job-registry',
    run: () => startAllRegisteredJobs(),
  },
  {
    name: 'setup-token',
    run: async (ctx) => {
      try {
        if ((await getInstallState(ctx.db)) === 'noAdmin') {
          await getSetupToken(ctx.db)
        }
      } catch (err) {
        root.warn(
          { err: err instanceof Error ? err.message : String(err) },
          'Failed to generate setup token on startup; will retry on first visit to /admin/setup',
        )
      }
    },
  },
  {
    name: 'process-pool',
    run: async () => {
      if (!import.meta.env.PROD) {
        return
      }
      try {
        await getProcessPool()
      } catch (err) {
        root.warn(
          { err: err instanceof Error ? err.message : String(err) },
          'Failed to warm sharp process pool on startup; will lazy-init on first upload',
        )
      }
    },
  },
  {
    name: 'running-phase',
    run: () => setServerPhase('running'),
  },
]

const RESTART_REPLAY_STEP_NAMES = ['job-registry', 'observability-runtime', 'observability-retention'] as const

async function loadContentRenderWarmup(): Promise<void> {
  await import('../render/warmup/content-cache')
}

export const RESTART_REPLAY_STEPS: readonly RestartReplayStep[] = [
  ...RESTART_REPLAY_STEP_NAMES.map((name) => {
    const step = BOOT_STEPS.find((candidate) => candidate.name === name)
    if (step === undefined) {
      throw new Error(`restart replay names a missing boot step: ${name}`)
    }
    if (step.once === true) {
      throw new Error(`restart replay names a once boot step: ${name}`)
    }
    return { name: step.name, run: (db: Database) => step.run({ db }) }
  }),
  { name: 'section-changes', run: () => runAllSectionChangeHandlers() },
]

export async function startKobato(options: StartKobatoOptions): Promise<Hono<Env>> {
  installProcessLifecycleListeners()
  await bootDatabase()
  await loadContentRenderWarmup()

  const app = createKobatoApp({
    mount: options.mount,
    installGate: options.installGate,
    cookieExemptPrefixes: options.cookieExemptPrefixes,
  })
  const listener = options.listener
  const httpServer = listener.mode === 'bind' ? listenKobato(app) : listener.server
  if (httpServer !== null) {
    setHttpServer(httpServer)
    options.onListening?.(httpServer)
  }
  if (listener.mode === 'host' && listener.server !== null) {
    root.info('🚧 Dev server started')
  }

  configureRestart({ app, getDb, refreshSettings: refreshBlogSettings, replaySteps: RESTART_REPLAY_STEPS })

  await runBootSteps(BOOT_STEPS, { db: getDb() })

  return app
}
