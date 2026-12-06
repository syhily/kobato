import { renderHook } from '@tests/utils/hook'
import { installSettingsUpdateStub, type SettingsUpdateStub } from '@tests/utils/stub-settings-update'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useSettingsCard } from '@/ui/settings/shell/use-settings-card'

interface Source {
  title: string
  description: string
}

interface State {
  title: string
}

function makeHook(source: Source) {
  return () =>
    useSettingsCard<Source, State>({
      section: 'general',
      source,
      toState: (s) => ({ title: s.title }),
      fromState: (state) => ({ title: state.title }),
    })
}

describe('ui/admin/settings/shell/useSettingsCard', () => {
  let stub: SettingsUpdateStub

  beforeEach(() => {
    stub = installSettingsUpdateStub()
  })

  it('seeds the form from the source', () => {
    const source: Source = { title: 'Hello', description: 'World' }
    const { form, display, settingGroupProps } = renderHook(makeHook(source))
    expect(form.getValues()).toEqual({ title: 'Hello' })
    expect(display).toEqual(source)
    expect(settingGroupProps.saveState).toBe('idle')
  })

  it('reports the saving flag from the mutation', () => {
    const { isSaving } = renderHook(makeHook({ title: 'A', description: 'B' }))
    expect(isSaving).toBe(false)
  })

  it('posts only the owned fields that moved since the acknowledged baseline', async () => {
    const source: Source = { title: 'Hello', description: 'World' }
    const { form, save } = renderHook(makeHook(source))
    form.setValue('title', 'Updated')
    void save()
    await vi.waitFor(() => expect(stub.commits).toHaveLength(1))
    expect(stub.commits[0]).toEqual({ section: 'general', payload: { title: 'Updated' } })
  })

  it('does not mutate unrelated source fields', async () => {
    const source: Source = { title: 'Original', description: 'Keep' }
    const { form, save, display } = renderHook(makeHook(source))
    form.setValue('title', 'Changed')
    void save()
    await vi.waitFor(() => expect(stub.commits).toHaveLength(1))
    expect(display).toEqual(source)
  })

  it('flushOnBlur is a no-op when the form is clean', () => {
    const source: Source = { title: 'Hello', description: 'World' }
    const { flushOnBlur } = renderHook(makeHook(source))
    flushOnBlur()
    flushOnBlur()
    expect(stub.commits).toHaveLength(0)
  })

  it('does not auto-save on change (debounce removed)', async () => {
    const source: Source = { title: 'Hello', description: 'World' }
    const { form } = renderHook(makeHook(source))
    form.setValue('title', 'Typed')
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(stub.commits).toHaveLength(0)
  })
})
