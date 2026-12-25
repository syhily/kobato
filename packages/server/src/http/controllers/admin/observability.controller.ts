import type { ObservabilityProvisionOutcome } from '@kobato/api/contracts/admin/observability'
import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { ObservabilitySettingsSlice } from '@kobato/server/domains/observability/config'
import type { AuthedHandlerContext } from '@kobato/server/http/request-context'

import { idFromString } from '@kobato/api/floor/utils/id'
import { adminObservabilityContract } from '@kobato/api/rpc/admin/observability'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { currentObservabilityAssetFingerprint } from '@kobato/server/domains/observability/assets'
import { observabilityConnectionFingerprint } from '@kobato/server/domains/observability/config'
import {
  assertObservabilityProvisionable,
  getLastProbedVersion,
  isObservabilityConnectionVerified,
  testObservabilityConnection,
} from '@kobato/server/domains/observability/connection'
import { createO2Client } from '@kobato/server/domains/observability/o2-client'
import { runObservabilityProvisioning } from '@kobato/server/domains/observability/provision'
import {
  getObservabilityRuntimeStatus,
  syncObservabilityRuntime,
} from '@kobato/server/domains/observability/runtime-manager'
import { updateBlogSettingsSection } from '@kobato/server/domains/settings/service'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { DomainError, carriesErrorMessageDescriptor, descriptorFor } from '@kobato/server/infra/http/errors'

function readSavedSite(context: AuthedHandlerContext): ObservabilitySettingsSlice | null {
  return context.settings?.observability?.observability ?? null
}

function requireSavedSite(context: AuthedHandlerContext): ObservabilitySettingsSlice {
  const site = readSavedSite(context)
  if (site === null) {
    throw new DomainError(
      'BAD_REQUEST',
      descriptorFor('admin.settings.observability.error.incomplete', { field: 'endpoint' }),
    )
  }
  return site
}

function settingsWriter(context: AuthedHandlerContext) {
  const editorId = idFromString(context.viewer.id)
  return async (patch: { rumClientToken?: string; provisionedFingerprint?: string; verifiedFingerprint?: string }) => {
    await updateBlogSettingsSection(context.db, 'observability', { observability: patch }, editorId, {
      currentBundle: context.settings,
      settingsStore: context.runtime.settingsStore,
    })
  }
}

function provisionFailureDescriptor(error: unknown): ErrorMessageDescriptor {
  if (carriesErrorMessageDescriptor(error)) {
    return error.descriptor
  }
  return descriptorFor('admin.settings.observability.error.provisionFailed')
}

async function provisionAfterConnectionTest(
  context: AuthedHandlerContext,
  site: ObservabilitySettingsSlice,
): Promise<ObservabilityProvisionOutcome> {
  try {
    const result = await runObservabilityProvisioning({
      client: createO2Client({
        endpoint: site.endpoint,
        organization: site.organization,
        username: site.username,
        password: site.password ?? '',
      }),
      organization: site.organization,
      currentRumToken: site.rumClientToken ?? '',
      persist: settingsWriter(context),
    })
    return { status: 'succeeded', ...result }
  } catch (error) {
    return { status: 'failed', descriptor: provisionFailureDescriptor(error) }
  }
}

const impl = implementForAccess(adminObservabilityContract, 'admin')

const testConnection = impl.testConnection.handler(async ({ context }) => {
  const site = requireSavedSite(context)
  const result = await testObservabilityConnection(site)

  const fingerprint = observabilityConnectionFingerprint(site)
  await settingsWriter(context)({ verifiedFingerprint: fingerprint })
  const verifiedSettings = context.runtime.settingsStore.bundle()

  const provisionOutcome = await provisionAfterConnectionTest(context, site)

  recordAuditEventFromContext(context, {
    action: 'observability_connection_tested',
    resourceType: 'observability',
    resourceId: site.organization,
    details: {
      organizationCreated: result.organization === 'created',
      version: result.version,
      provision: provisionOutcome.status,
      ...(provisionOutcome.status === 'succeeded'
        ? { dashboards: provisionOutcome.dashboards, rumToken: provisionOutcome.rumToken }
        : { provisionError: provisionOutcome.descriptor.messageKey }),
    },
  })
  if (provisionOutcome.status === 'failed') {
    recordAuditEventFromContext(context, {
      action: 'observability_provisioning_failed',
      resourceType: 'observability',
      resourceId: site.organization,
      details: { messageKey: provisionOutcome.descriptor.messageKey },
    })
  }

  await syncObservabilityRuntime(verifiedSettings, context.runtime.integrations.observability)
  return {
    ok: true as const,
    version: result.version,
    organization: result.organization,
    provision: provisionOutcome,
  }
})

const provision = impl.provision.handler(async ({ context }) => {
  const site = requireSavedSite(context)
  assertObservabilityProvisionable(site)

  const result = await runObservabilityProvisioning({
    client: createO2Client({
      endpoint: site.endpoint,
      organization: site.organization,
      username: site.username,
      password: site.password ?? '',
    }),
    organization: site.organization,
    currentRumToken: site.rumClientToken ?? '',
    persist: settingsWriter(context),
  })

  recordAuditEventFromContext(context, {
    action: 'observability_assets_provisioned',
    resourceType: 'observability',
    resourceId: site.organization,
    details: {
      organization: result.organization,
      rumToken: result.rumToken,
      pipeline: result.pipeline,
      dashboards: result.dashboards,
      provisionedFingerprint: result.provisionedFingerprint,
    },
  })

  const latestBundle = context.runtime.settingsStore.bundle()
  await syncObservabilityRuntime(latestBundle, context.runtime.integrations.observability)
  return result
})

const status = impl.status.handler(({ context }) => {
  const site = readSavedSite(context)
  const currentAssets = currentObservabilityAssetFingerprint()
  const stored = site?.provisionedFingerprint ?? ''
  const runtime = getObservabilityRuntimeStatus()
  return {
    runtime: { phase: runtime.phase, lastError: runtime.lastError, lastExportError: runtime.lastExportError },
    verified: isObservabilityConnectionVerified(site),
    provisioned: stored !== '',
    provisionedCurrent: stored !== '' && currentAssets !== null && stored === currentAssets,
    version: getLastProbedVersion(),
  }
})

export const adminObservabilityRouter = impl.router({ testConnection, provision, status })
