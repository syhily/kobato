import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { SettingsSectionPatch } from '@kobato/api/floor/settings/types'
import type z from 'zod'

import { zodIssueParams } from '@kobato/api/contracts/zod-message-ids'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { getLogger } from '@kobato/sdk/document/logger'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  type DefaultValues,
  type FieldError,
  type FieldErrors,
  type FieldPath,
  type FieldValues,
  type Resolver,
  type UseFormReturn,
  useForm,
} from 'react-hook-form'
import { toast } from 'sonner'

import { useSettingsFlushContext } from '@/ui/settings/shell/SettingsFlushProvider'
import { useSettingsMutation } from '@/ui/settings/use-settings-mutation'

const log = getLogger('settings.card')

interface UseSettingsCardBaseOptions<TSource extends object, TState extends FieldValues> {
  source: TSource
  toState: (source: TSource) => TState
  schema?: z.ZodType<TState, any>
  onSaved?: (section: TSource) => void
}

type UseSettingsCardOptions<TSource extends object, TState extends FieldValues> = {
  [Section in SettingsSection]: UseSettingsCardBaseOptions<TSource, TState> & {
    section: Section
    fromState: (state: TState) => SettingsSectionPatch<Section>
  }
}[SettingsSection]

interface UseSettingsCardResult<TSource extends object, TState extends FieldValues> {
  form: UseFormReturn<TState>
  isSaving: boolean
  save: (field?: string) => Promise<boolean>
  flushOnBlur: () => void
  flush: () => Promise<boolean>
  display: TSource
  settingGroupProps: {
    saveState: 'idle' | 'saving' | 'saved' | 'error'
  }
}

type PathContainer = Record<string, unknown> | unknown[]

function isPathContainer(value: unknown): value is PathContainer {
  return isRecord(value) || Array.isArray(value)
}

function pathKey(p: PropertyKey): string {
  return typeof p === 'string' ? p : String(p)
}

function childAt(value: PathContainer, key: string): unknown {
  if (Array.isArray(value)) {
    const index = Number(key)
    return Number.isInteger(index) && index >= 0 ? value[index] : undefined
  }
  return value[key]
}

function assignChild(container: PathContainer, key: string, value: unknown): void {
  if (Array.isArray(container)) {
    const index = Number(key)
    if (Number.isInteger(index) && index >= 0) {
      container[index] = value
    }
    return
  }
  container[key] = value
}

function buildZodErrors<T extends FieldValues>(
  issues: { code: string; message: string; path: PropertyKey[] }[],
): FieldErrors<T> {
  const errors: Record<string, unknown> = {}
  for (const issue of issues) {
    if (issue.path.length === 0) {
      errors.root = { type: issue.code, message: issue.message } satisfies FieldError
      continue
    }
    let current: PathContainer = errors
    for (let i = 0; i < issue.path.length - 1; i++) {
      const key = pathKey(issue.path[i])
      const nextKey = issue.path[i + 1]
      const existing = childAt(current, key)
      const next: PathContainer = isPathContainer(existing) ? existing : typeof nextKey === 'number' ? [] : {}
      if (next !== existing) {
        assignChild(current, key, next)
      }
      current = next
    }
    assignChild(current, pathKey(issue.path[issue.path.length - 1] ?? 'root'), {
      type: issue.code,
      message: issue.message,
    } satisfies FieldError)
  }
  return unsafeCast<FieldErrors<T>>(errors)
}

function firstErrorMessage(node: unknown): string | undefined {
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = firstErrorMessage(item)
      if (found !== undefined) {
        return found
      }
    }
    return undefined
  }
  if (isRecord(node)) {
    if (typeof node.message === 'string') {
      return node.message
    }
    for (const value of Object.values(node)) {
      const found = firstErrorMessage(value)
      if (found !== undefined) {
        return found
      }
    }
  }
  return undefined
}

function getPathValue(values: unknown, path: string): unknown {
  let node = values
  for (const key of path.split('.')) {
    if (!isPathContainer(node)) {
      return undefined
    }
    node = childAt(node, key)
  }
  return node
}

function setPathValue(draft: unknown, path: string, value: unknown): void {
  const keys = path.split('.')
  let node = draft
  for (const key of keys.slice(0, -1)) {
    if (!isPathContainer(node)) {
      return
    }
    node = childAt(node, key)
  }
  if (isPathContainer(node) && keys.length > 0) {
    assignChild(node, keys[keys.length - 1] ?? '', value)
  }
}

function sparseDiff(base: unknown, next: unknown): unknown {
  if (isRecord(base) && isRecord(next)) {
    const out: Record<string, unknown> = {}
    let changed = false
    for (const key of Object.keys(next)) {
      const diff = sparseDiff(base[key], next[key])
      if (diff !== undefined) {
        out[key] = diff
        changed = true
      }
    }
    return changed ? out : undefined
  }
  if (Array.isArray(base) || Array.isArray(next)) {
    return JSON.stringify(base) === JSON.stringify(next) ? undefined : next
  }
  return Object.is(base, next) ? undefined : next
}

function sparseSectionPatch<Section extends SettingsSection>(
  base: SettingsSectionPatch<Section>,
  next: SettingsSectionPatch<Section>,
): SettingsSectionPatch<Section> | undefined {
  return unsafeCast<SettingsSectionPatch<Section> | undefined>(sparseDiff(base, next))
}

export function useSettingsCard<TSource extends object, TState extends FieldValues>({
  section,
  source,
  toState,
  fromState,
  schema,
  onSaved,
}: UseSettingsCardOptions<TSource, TState>): UseSettingsCardResult<TSource, TState> {
  const [savedSource, setSavedSource] = useState<TSource | null>(null)
  const { commit, isPending, status } = useSettingsMutation()
  const { localizeMessage, t } = useI18n()
  const localizeIssues = useCallback(
    <Issue extends { message: string }>(issues: Issue[]): Issue[] =>
      issues.map((issue) => ({
        ...issue,
        message: localizeMessage(issue.message, zodIssueParams(issue)),
      })),
    [localizeMessage],
  )
  const { registerFlush } = useSettingsFlushContext()

  const initialValues = useMemo<TState>(() => toState(source), [source, toState])

  const resolver = useMemo<Resolver<TState> | undefined>(() => {
    if (!schema) {
      return undefined
    }
    return async (values) => {
      const result = await schema.safeParseAsync(values)
      if (result.success) {
        return { values: result.data, errors: {} }
      }
      return { values: {}, errors: buildZodErrors<TState>(localizeIssues(result.error.issues)) }
    }
  }, [schema, localizeIssues])

  const form = useForm<TState>({
    defaultValues: unsafeCast<DefaultValues<TState>>(initialValues),
    resolver,
    mode: 'onChange',
  })
  const { reset, handleSubmit, getValues, setValue } = form

  const [lastCommitted, setLastCommittedState] = useState<TState>(initialValues)
  const lastCommittedRef = useRef(lastCommitted)
  const setLastCommitted = useCallback((next: TState) => {
    lastCommittedRef.current = next
    setLastCommittedState(next)
  }, [])
  useEffect(() => {
    lastCommittedRef.current = lastCommitted
  }, [lastCommitted])

  const [lastSourceSnapshot, setLastSourceSnapshot] = useState<TSource>(source)
  if (source !== lastSourceSnapshot) {
    setLastSourceSnapshot(source)

    const currentValues = getValues()
    const hasUncommittedEdits = JSON.stringify(currentValues) !== JSON.stringify(lastCommitted)

    if (!hasUncommittedEdits) {
      const next = toState(source)
      if (JSON.stringify(next) !== JSON.stringify(currentValues)) {
        reset(unsafeCast<DefaultValues<TState>>(next))
        setLastCommittedState(next)
      }
      if (savedSource !== null) {
        setSavedSource(null)
      }
    }
  }

  const chainRef = useRef<Promise<void>>(Promise.resolve())
  const pendingRef = useRef<Promise<unknown> | null>(null)

  const runExclusive = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = chainRef.current.then(task, task)
    pendingRef.current = run
    chainRef.current = run.then(
      () => undefined,
      () => undefined,
    )
    const clear = () => {
      if (pendingRef.current === run) {
        pendingRef.current = null
      }
    }
    void run.then(clear, clear)
    return run
  }, [])

  const isDirty = useCallback(() => {
    return JSON.stringify(getValues()) !== JSON.stringify(lastCommittedRef.current)
  }, [getValues])

  const commitWhole = useCallback(
    (): Promise<boolean> =>
      runExclusive(async () => {
        const submittedRaw = getValues()
        return new Promise<boolean>((resolve) => {
          void handleSubmit(
            async (values) => {
              try {
                const patch = sparseSectionPatch(fromState(lastCommittedRef.current), fromState(values))
                if (patch === undefined) {
                  setLastCommitted(submittedRaw)
                  resolve(true)
                  return
                }
                const result = await commit(section, patch)
                if (result.ok) {
                  const savedSection = unsafeCast<TSource>(result.section)
                  setSavedSource(savedSection)
                  setLastCommitted(submittedRaw)
                  onSaved?.(savedSection)
                  resolve(true)
                } else {
                  setSavedSource(null)
                  resolve(false)
                }
              } catch (error) {
                log.warn('settings save threw', { section, error })
                setSavedSource(null)
                resolve(false)
              }
            },
            (errors) => {
              toast.error(t('admin.settings.shell.unsavedTitle'), {
                description: firstErrorMessage(errors) ?? t('admin.settings.shell.unsavedDescription'),
              })
              log.debug('Settings save validation failed', { errors })
              resolve(false)
            },
          )()
        })
      }),
    [runExclusive, getValues, handleSubmit, fromState, commit, section, onSaved, setLastCommitted, t],
  )

  const revertField = useCallback(
    (field: string, base: TState, submitted: unknown) => {
      if (!Object.is(getPathValue(getValues(), field), submitted)) {
        return
      }
      setValue(unsafeCast<FieldPath<TState>>(field), unsafeCast<never>(getPathValue(base, field)))
    },
    [getValues, setValue],
  )

  const commitField = useCallback(
    (field: string): Promise<boolean> =>
      runExclusive(async () => {
        const base = lastCommittedRef.current
        const submitted = getPathValue(getValues(), field)
        const scoped = structuredClone(base)
        setPathValue(scoped, field, submitted)

        const patch = sparseSectionPatch(fromState(base), fromState(scoped))
        if (patch === undefined) {
          return true
        }

        if (schema) {
          const result = await schema.safeParseAsync(scoped)
          if (!result.success) {
            revertField(field, base, submitted)
            toast.error(t('admin.settings.shell.unsavedTitle'), {
              description:
                firstErrorMessage(buildZodErrors<TState>(localizeIssues(result.error.issues))) ??
                t('admin.settings.shell.unsavedDescription'),
            })
            log.debug('Settings field save validation failed, rolled back', { field, errors: result.error.issues })
            return false
          }
        }

        try {
          const result = await commit(section, patch)
          if (result.ok) {
            const savedSection = unsafeCast<TSource>(result.section)
            setSavedSource(savedSection)
            setLastCommitted(scoped)
            onSaved?.(savedSection)
            return true
          }
          revertField(field, base, submitted)
          setSavedSource(null)
          return false
        } catch (error) {
          log.warn('settings field save threw', { section, field, error })
          revertField(field, base, submitted)
          setSavedSource(null)
          return false
        }
      }),
    [
      runExclusive,
      schema,
      getValues,
      revertField,
      commit,
      section,
      fromState,
      onSaved,
      localizeIssues,
      t,
      setLastCommitted,
    ],
  )

  const save = useCallback(
    (field?: string): Promise<boolean> => {
      return field === undefined ? commitWhole() : commitField(field)
    },
    [commitWhole, commitField],
  )

  const FLUSH_MAX_ATTEMPTS = 3
  const flush = useCallback(async (): Promise<boolean> => {
    try {
      for (let attempt = 0; attempt < FLUSH_MAX_ATTEMPTS; attempt += 1) {
        const pending = pendingRef.current
        if (pending !== null) {
          const settled = await pending.then(
            (value: unknown) => value !== false,
            () => false,
          )
          if (!settled) {
            return false
          }
          continue
        }
        if (!isDirty()) {
          return true
        }
        if (!(await commitWhole())) {
          return false
        }
      }
      return !isDirty()
    } catch (error) {
      log.warn('settings flush threw', { section, error })
      return false
    }
  }, [commitWhole, isDirty, section])

  const flushOnBlur = useCallback(() => {
    if (!isDirty()) {
      return
    }
    void commitWhole().catch((error: unknown) => {
      log.warn('settings blur flush threw', { section, error })
    })
  }, [isDirty, commitWhole, section])

  useEffect(() => {
    return registerFlush(section, flush)
  }, [registerFlush, section, flush])

  return {
    form,
    isSaving: isPending,
    save,
    flushOnBlur,
    flush,
    display: savedSource ?? source,
    settingGroupProps: {
      saveState: status,
    },
  }
}
