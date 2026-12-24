import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { SectionAdminOutput, SettingsSectionPatch } from '@kobato/api/floor/settings/types'

import { matchSectionUpdateOutput } from '@kobato/api/contracts/admin/settings'
import { applySectionUpdateToBootstrap } from '@kobato/api/floor/settings/projection'
import { orpc } from '@kobato/sdk/browser/client'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { toastApiError } from '@kobato/sdk/document/toast-api-error'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'

import { settingsBootstrapQueryOptions } from '@/ui/settings/shell/settings-cache'

export type SettingsCommitResult<Section extends SettingsSection> =
  | { ok: true; value: SectionAdminOutput<Section> }
  | { ok: false }

export interface UseSettingsMutationResult {
  commit: <Section extends SettingsSection>(
    section: Section,
    payload: SettingsSectionPatch<Section>,
  ) => Promise<SettingsCommitResult<Section>>
  isPending: boolean
  status: 'idle' | 'saving' | 'saved' | 'error'
}

export function useSettingsMutation(): UseSettingsMutationResult {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  useEffect(() => {
    if (status === 'saved') {
      const timer = setTimeout(() => setStatus('idle'), 2000)
      return () => clearTimeout(timer)
    }
  }, [status])

  const updateMutation = useMutation({
    mutationFn: ({ section, payload }: { section: SettingsSection; payload: Record<string, unknown> }) =>
      orpc.admin.settings.update({ section, payload }),
    onSuccess: (result) => {
      queryClient.setQueryData(settingsBootstrapQueryOptions.queryKey, (prev) =>
        prev === undefined ? prev : applySectionUpdateToBootstrap(prev, result),
      )
    },
  })

  const commit = useCallback(
    async <Section extends SettingsSection>(
      section: Section,
      payload: SettingsSectionPatch<Section>,
    ): Promise<SettingsCommitResult<Section>> => {
      setStatus('saving')
      try {
        const result = await updateMutation.mutateAsync({ section, payload: { ...payload } })
        const value = matchSectionUpdateOutput(result, section)
        if (value === undefined) {
          setStatus('error')
          toastApiError(
            new Error(`settings response section mismatch: expected ${section}`),
            'admin.toast.saveFailed',
            t,
          )
          return { ok: false }
        }
        setStatus('saved')
        for (const warning of result.warnings) {
          toast.warning(warning)
        }
        return { ok: true, value }
      } catch (error: unknown) {
        setStatus('error')
        toastApiError(error, 'admin.toast.saveFailed', t)
        return { ok: false }
      }
    },
    [updateMutation, t],
  )

  return {
    commit,
    isPending: updateMutation.isPending,
    status,
  }
}
