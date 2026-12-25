// @vitest-environment happy-dom

import type { ReactElement } from 'react'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { testQueryClient } from '@tests/utils/render'
import {
  installSettingsUpdateStub,
  settingsUpdateFailure,
  type SettingsUpdateStub,
} from '@tests/utils/stub-settings-update'

function renderUi(ui: ReactElement) {
  return render(<QueryClientProvider client={testQueryClient}>{wrapWithI18n(ui)}</QueryClientProvider>)
}
import { clearTestToasts, toastSnapshots } from '@tests/utils/toast-probe'
import { useWatch } from 'react-hook-form'
import { beforeEach, describe, expect, it } from 'vitest'
import z from 'zod'

import { useSettingsCard } from '@/ui/settings/shell/use-settings-card'

type Source = NonNullable<typeof TEST_BLOG_SETTINGS_BUNDLE.siteIdentity>
const BASE: Source = structuredClone(TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!)
const src = (title: string): Source => ({ ...BASE, title })

interface State {
  title: string
}

function makeCardProps(source: Source, schema?: z.ZodType<State>) {
  return {
    section: 'general' as const,
    source,
    schema,
    toState: (s: Source): State => ({ title: s.title }),
    fromState: (state: State) => ({ title: state.title }),
  }
}

const trimmedTitleSchema = z.object({ title: z.string().trim().min(1) })
const maxLengthSchema = z.object({ title: z.string().trim().max(5) })
const requiredTitleSchema = z.object({ title: z.string().trim().min(1, '请填写站点标题') })
const minTwoTitleSchema = z.object({ title: z.string().trim().min(2, '太短') })
const s3FieldRequiredSchema = z.object({
  title: z
    .string()
    .trim()
    .superRefine((value, ctx) => {
      if (value === 'bad') {
        ctx.addIssue({
          code: 'custom',
          message: 'admin.settings.assets.error.s3FieldRequired',
          params: { label: 'Bucket' },
        })
      }
    }),
})

const settleSaveChains = async () => {
  await new Promise((resolve) => setImmediate(resolve))
  await new Promise((resolve) => setImmediate(resolve))
}

describe('useSettingsCard — schema-aware save baseline', () => {
  let stub: SettingsUpdateStub

  beforeEach(() => {
    stub = installSettingsUpdateStub()
    clearTestToasts()
  })

  it('stays clean after saving a value the schema trims — no repeat PATCH on later flushes', async () => {
    function Harness({ source }: { source: Source }) {
      const { form, flushOnBlur } = useSettingsCard(makeCardProps(source, trimmedTitleSchema))
      return <input aria-label="title" {...form.register('title')} onBlur={flushOnBlur} />
    }

    renderUi(<Harness source={src('Hello')} />)
    const input = screen.getByRole('textbox', { name: 'title' })

    fireEvent.change(input, { target: { value: '  Typed  ' } })
    fireEvent.blur(input)
    await waitFor(() => expect(stub.commits).toHaveLength(1))
    expect(stub.commits[0]).toEqual({ section: 'general', payload: { title: 'Typed' } })

    fireEvent.blur(input)
    await settleSaveChains()
    expect(stub.commits).toHaveLength(1)
  })

  it('keeps the invalid input and its error when validation rejects a whole-card save', async () => {
    function Harness({ source }: { source: Source }) {
      const { form, save } = useSettingsCard(makeCardProps(source, requiredTitleSchema))
      return (
        <div>
          <input aria-label="title" {...form.register('title')} />
          <span data-testid="error">{form.formState.errors.title?.message ?? ''}</span>
          <button
            type="button"
            onClick={() => {
              void save()
            }}
          >
            save
          </button>
        </div>
      )
    }

    renderUi(<Harness source={src('Hello')} />)
    const input = screen.getByRole('textbox', { name: 'title' })

    fireEvent.change(input, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'save' }))

    await waitFor(() => expect(toastSnapshots('error')).toHaveLength(1))
    expect(toastSnapshots('error')[0]).toMatchObject({ title: '设置未保存', description: '请填写站点标题' })
    expect(stub.commits).toHaveLength(0)
    expect(input).toHaveValue('')
    expect(screen.getByTestId('error')).toHaveTextContent('请填写站点标题')
  })

  it('keeps the invalid input and its error through a blur-triggered flush', async () => {
    function Harness({ source }: { source: Source }) {
      const { form, flushOnBlur } = useSettingsCard(makeCardProps(source, minTwoTitleSchema))
      return (
        <div>
          <input aria-label="title" {...form.register('title')} onBlur={flushOnBlur} />
          <span data-testid="error">{form.formState.errors.title?.message ?? ''}</span>
        </div>
      )
    }

    renderUi(<Harness source={src('Hello')} />)
    const input = screen.getByRole('textbox', { name: 'title' })

    fireEvent.change(input, { target: { value: 'A' } })
    fireEvent.blur(input)

    await waitFor(() => expect(toastSnapshots('error')).toHaveLength(1))
    expect(stub.commits).toHaveLength(0)
    expect(input).toHaveValue('A')
    expect(screen.getByTestId('error')).toHaveTextContent('太短')
  })

  it('localizes a custom issue through its own params bag ({label})', async () => {
    function Harness({ source }: { source: Source }) {
      const { form, save } = useSettingsCard(makeCardProps(source, s3FieldRequiredSchema))
      return (
        <div>
          <input aria-label="title" {...form.register('title')} />
          <button
            type="button"
            onClick={() => {
              void save()
            }}
          >
            save
          </button>
        </div>
      )
    }

    renderUi(<Harness source={src('Hello')} />)
    const input = screen.getByRole('textbox', { name: 'title' })

    fireEvent.change(input, { target: { value: 'bad' } })
    fireEvent.click(screen.getByRole('button', { name: 'save' }))

    await waitFor(() => expect(toastSnapshots('error')).toHaveLength(1))
    expect(toastSnapshots('error')[0]).toMatchObject({
      title: '设置未保存',
      description: '开启 S3 上传时「Bucket」必填',
    })
    expect(input).toHaveValue('bad')
  })

  it('localizes a Zod default issue when the schema leaves the message slot empty', async () => {
    function Harness({ source }: { source: Source }) {
      const { form, save } = useSettingsCard(makeCardProps(source, maxLengthSchema))
      return (
        <div>
          <input aria-label="title" {...form.register('title')} />
          <button
            type="button"
            onClick={() => {
              void save()
            }}
          >
            save
          </button>
        </div>
      )
    }

    renderUi(<Harness source={src('Hello')} />)
    const input = screen.getByRole('textbox', { name: 'title' })

    fireEvent.change(input, { target: { value: 'abcdef' } })
    fireEvent.click(screen.getByRole('button', { name: 'save' }))

    await waitFor(() => expect(toastSnapshots('error')).toHaveLength(1))
    expect(toastSnapshots('error')[0]).toMatchObject({ title: '设置未保存', description: '字符串长度最多 5 个字符' })
    expect(input).toHaveValue('abcdef')
  })
})

type ToggleSource = NonNullable<typeof TEST_BLOG_SETTINGS_BUNDLE.observability>

interface ToggleState {
  title: string
  enabled: boolean
}

const toggleSource = (title: string, enabled: boolean): ToggleSource => ({
  observability: {
    ...structuredClone(TEST_BLOG_SETTINGS_BUNDLE.observability!.observability),
    endpoint: title,
    enabled,
  },
})

function makeToggleProps(source: ToggleSource, schema?: z.ZodType<ToggleState>) {
  return {
    section: 'observability' as const,
    source,
    schema,
    toState: (s: ToggleSource): ToggleState => ({ title: s.observability.endpoint, enabled: s.observability.enabled }),
    fromState: (state: ToggleState) => ({ observability: { endpoint: state.title, enabled: state.enabled } }),
  }
}

const rejectEnabledSchema = z.object({
  title: z.string().trim(),
  enabled: z.boolean().refine((v) => v === false, '当前不允许开启'),
})

describe('useSettingsCard — field-scoped save (P1-13)', () => {
  let stub: SettingsUpdateStub

  beforeEach(() => {
    stub = installSettingsUpdateStub()
    clearTestToasts()
  })

  it('a switch save commits ONLY its own field — a sibling’s half-typed text never rides along', async () => {
    function Harness({ source }: { source: ToggleSource }) {
      const { form, save, flushOnBlur } = useSettingsCard(makeToggleProps(source))
      return (
        <div>
          <input aria-label="title" {...form.register('title')} onBlur={flushOnBlur} />
          <button
            type="button"
            onClick={() => {
              form.setValue('enabled', true)
              void save('enabled')
            }}
          >
            toggle
          </button>
        </div>
      )
    }

    renderUi(<Harness source={toggleSource('Hello', false)} />)
    const input = screen.getByRole('textbox', { name: 'title' })

    fireEvent.change(input, { target: { value: 'Half typed' } })
    fireEvent.click(screen.getByRole('button', { name: 'toggle' }))

    await waitFor(() => expect(stub.commits).toHaveLength(1))
    expect(stub.commits[0]).toEqual({ section: 'observability', payload: { observability: { enabled: true } } })

    fireEvent.blur(input)
    await waitFor(() => expect(stub.commits).toHaveLength(2))
    expect(stub.commits[1]).toEqual({
      section: 'observability',
      payload: { observability: { endpoint: 'Half typed' } },
    })
  })

  it('a rejected field save rolls back only the trigger field and preserves sibling edits', async () => {
    function Harness({ source }: { source: ToggleSource }) {
      const { form, save } = useSettingsCard(makeToggleProps(source, rejectEnabledSchema))
      return (
        <div>
          <input aria-label="title" {...form.register('title')} />
          <button
            type="button"
            onClick={() => {
              form.setValue('enabled', true)
              void save('enabled')
            }}
          >
            toggle
          </button>
        </div>
      )
    }

    renderUi(<Harness source={toggleSource('Hello', false)} />)
    const input = screen.getByRole('textbox', { name: 'title' })

    fireEvent.change(input, { target: { value: 'Half typed' } })
    fireEvent.click(screen.getByRole('button', { name: 'toggle' }))

    await waitFor(() => expect(toastSnapshots('error')).toHaveLength(1))
    expect(toastSnapshots('error')[0]).toMatchObject({ title: '设置未保存', description: '当前不允许开启' })
    expect(stub.commits).toHaveLength(0)
    expect(input).toHaveValue('Half typed')
  })

  it('rolls a server-rejected field commit back to the committed value, and a later flush never re-posts it', async () => {
    function Harness({ source }: { source: ToggleSource }) {
      const { form, save, flushOnBlur } = useSettingsCard(makeToggleProps(source))
      const enabled = useWatch({ control: form.control, name: 'enabled' })
      return (
        <div>
          <input aria-label="title" {...form.register('title')} onBlur={flushOnBlur} />
          <output data-testid="enabled">{String(enabled)}</output>
          <button
            type="button"
            onClick={() => {
              form.setValue('enabled', true)
              void save('enabled')
            }}
          >
            toggle
          </button>
        </div>
      )
    }

    let seen = 0
    stub.respond(() => {
      seen += 1
      if (seen === 1) {
        settingsUpdateFailure()
      }
      return { warnings: [], section: {} }
    })
    renderUi(<Harness source={toggleSource('Hello', false)} />)
    const input = screen.getByRole('textbox', { name: 'title' })

    fireEvent.change(input, { target: { value: 'Half typed' } })
    fireEvent.click(screen.getByRole('button', { name: 'toggle' }))

    await waitFor(() => expect(stub.commits).toHaveLength(1))
    expect(stub.commits[0]).toEqual({ section: 'observability', payload: { observability: { enabled: true } } })
    await waitFor(() => expect(screen.getByTestId('enabled')).toHaveTextContent('false'))
    expect(input).toHaveValue('Half typed')

    fireEvent.blur(input)
    await waitFor(() => expect(stub.commits).toHaveLength(2))
    expect(stub.commits[1]).toEqual({
      section: 'observability',
      payload: { observability: { endpoint: 'Half typed' } },
    })
  })

  it('does not clobber a newer edit when the in-flight field commit is rejected', async () => {
    const gate = deferred<null>()
    function Harness({ source }: { source: ToggleSource }) {
      const { form, save } = useSettingsCard(makeToggleProps(source))
      const enabled = useWatch({ control: form.control, name: 'enabled' })
      return (
        <div>
          <output data-testid="enabled">{String(enabled)}</output>
          <button
            type="button"
            onClick={() => {
              form.setValue('enabled', true)
              void save('enabled')
            }}
          >
            toggle
          </button>
          <button
            type="button"
            onClick={() => {
              form.setValue('enabled', false)
            }}
          >
            re-edit
          </button>
        </div>
      )
    }

    let first = true
    stub.respond(() => {
      if (first) {
        first = false
        return gate.promise.then(() => {
          settingsUpdateFailure()
        })
      }
      return { warnings: [], section: {} }
    })
    renderUi(<Harness source={toggleSource('Hello', false)} />)

    fireEvent.click(screen.getByRole('button', { name: 'toggle' }))
    await waitFor(() => expect(stub.commits).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: 're-edit' }))
    gate.resolve(null)
    await waitFor(() => expect(screen.getByTestId('enabled')).toHaveTextContent('false'))
  })

  it('a control that fired without moving its value commits nothing', async () => {
    function Harness({ source }: { source: ToggleSource }) {
      const { save } = useSettingsCard(makeToggleProps(source))
      return (
        <button
          type="button"
          onClick={() => {
            void save('enabled')
          }}
        >
          reselect
        </button>
      )
    }

    renderUi(<Harness source={toggleSource('Hello', false)} />)
    fireEvent.click(screen.getByRole('button', { name: 'reselect' }))
    await settleSaveChains()
    expect(stub.commits).toHaveLength(0)
  })
})

type TwoFieldSource = Source

interface TwoFieldState {
  title: string
  other: string
}

const twoFieldSource = (title: string, other: string): TwoFieldSource => ({ ...BASE, title, description: other })

function makeTwoFieldProps(source: TwoFieldSource, schema?: z.ZodType<TwoFieldState>) {
  return {
    section: 'general' as const,
    source,
    schema,
    toState: (s: TwoFieldSource): TwoFieldState => ({ title: s.title, other: s.description }),
    fromState: (state: TwoFieldState) => ({ title: state.title, description: state.other }),
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function FlushHarness({
  source,
  schema,
  results,
}: {
  source: TwoFieldSource
  schema?: z.ZodType<TwoFieldState>
  results: boolean[]
}) {
  const { form, save, flush, flushOnBlur } = useSettingsCard(makeTwoFieldProps(source, schema))
  return (
    <div>
      <input aria-label="title" {...form.register('title')} onBlur={flushOnBlur} />
      <input aria-label="other" {...form.register('other')} onBlur={flushOnBlur} />
      <button
        type="button"
        onClick={() => {
          void flush().then((ok) => results.push(ok))
        }}
      >
        flush
      </button>
      <button
        type="button"
        onClick={() => {
          form.setValue('other', 'scoped-value')
          void save('other')
        }}
      >
        save-other
      </button>
    </div>
  )
}

const tooShortFlushSchema = z.object({ title: z.string().trim().min(2, '太短'), other: z.string().trim() })

describe('useSettingsCard — awaitable flush + per-card serialization', () => {
  let stub: SettingsUpdateStub

  beforeEach(() => {
    stub = installSettingsUpdateStub()
    clearTestToasts()
  })

  it('resolves true for a clean card without posting', async () => {
    const results: boolean[] = []
    renderUi(<FlushHarness source={twoFieldSource('Hello', 'x')} results={results} />)

    fireEvent.click(screen.getByRole('button', { name: 'flush' }))
    await waitFor(() => expect(results).toEqual([true]))
    expect(stub.commits).toHaveLength(0)
  })

  it('dedupes two concurrent flushes into a single POST', async () => {
    const gate = deferred<null>()
    stub.respond(() => gate.promise.then(() => ({ warnings: [], section: { ...BASE, title: 'New' } })))
    const results: boolean[] = []
    renderUi(<FlushHarness source={twoFieldSource('Hello', 'x')} results={results} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'title' }), { target: { value: 'New' } })
    fireEvent.click(screen.getByRole('button', { name: 'flush' }))
    fireEvent.click(screen.getByRole('button', { name: 'flush' }))

    await waitFor(() => expect(stub.commits).toHaveLength(1))
    gate.resolve(null)
    await waitFor(() => expect(results).toEqual([true, true]))
    expect(stub.commits).toHaveLength(1)
  })

  it('waits for an in-flight field save, then commits the OTHER dirty field', async () => {
    const gate = deferred<null>()
    let first = true
    stub.respond((call) => {
      if (first) {
        first = false
        return gate.promise.then(() => ({ warnings: [], section: call.payload }))
      }
      return { warnings: [], section: call.payload }
    })
    const results: boolean[] = []
    renderUi(<FlushHarness source={twoFieldSource('Hello', 'x')} results={results} />)

    fireEvent.click(screen.getByRole('button', { name: 'save-other' }))
    await waitFor(() => expect(stub.commits).toHaveLength(1))
    fireEvent.change(screen.getByRole('textbox', { name: 'title' }), { target: { value: 'Typed' } })

    fireEvent.click(screen.getByRole('button', { name: 'flush' }))
    expect(stub.commits).toHaveLength(1)

    gate.resolve(null)
    await waitFor(() => expect(stub.commits).toHaveLength(2))
    expect(stub.commits[1]).toEqual({ section: 'general', payload: { title: 'Typed' } })
    await waitFor(() => expect(results).toEqual([true]))
  })

  it('keeps a value typed DURING the save dirty and posts it on the next round', async () => {
    const gate = deferred<null>()
    let first = true
    stub.respond((call) => {
      if (first) {
        first = false
        return gate.promise.then(() => ({ warnings: [], section: call.payload }))
      }
      return { warnings: [], section: call.payload }
    })
    const results: boolean[] = []
    renderUi(<FlushHarness source={twoFieldSource('Hello', 'x')} results={results} />)
    const input = screen.getByRole('textbox', { name: 'title' })

    fireEvent.change(input, { target: { value: 'First' } })
    fireEvent.click(screen.getByRole('button', { name: 'flush' }))
    await waitFor(() => expect(stub.commits).toHaveLength(1))

    fireEvent.change(input, { target: { value: 'Second' } })
    gate.resolve(null)

    await waitFor(() => expect(stub.commits).toHaveLength(2))
    expect(stub.commits[0]).toEqual({ section: 'general', payload: { title: 'First' } })
    expect(stub.commits[1]).toEqual({ section: 'general', payload: { title: 'Second' } })
    await waitFor(() => expect(results).toEqual([true]))
  })

  it('reports false on a validation failure WITHOUT resetting unsaved input', async () => {
    const results: boolean[] = []
    renderUi(<FlushHarness source={twoFieldSource('Hello', 'x')} schema={tooShortFlushSchema} results={results} />)
    const input = screen.getByRole('textbox', { name: 'title' })

    fireEvent.change(input, { target: { value: 'A' } })
    fireEvent.click(screen.getByRole('button', { name: 'flush' }))

    await waitFor(() => expect(results).toEqual([false]))
    expect(stub.commits).toHaveLength(0)
    expect(input).toHaveValue('A')
    expect(toastSnapshots('error')).toHaveLength(1)
  })

  it('reports false on a rejected commit and leaves the card dirty for a retry', async () => {
    let first = true
    stub.respond(() => {
      if (first) {
        first = false
        settingsUpdateFailure()
      }
      return { warnings: [], section: {} }
    })
    const results: boolean[] = []
    renderUi(<FlushHarness source={twoFieldSource('Hello', 'x')} results={results} />)
    const input = screen.getByRole('textbox', { name: 'title' })

    fireEvent.change(input, { target: { value: 'Retry me' } })
    fireEvent.click(screen.getByRole('button', { name: 'flush' }))
    await waitFor(() => expect(results).toEqual([false]))

    fireEvent.click(screen.getByRole('button', { name: 'flush' }))
    await waitFor(() => expect(results).toEqual([false, true]))
    expect(stub.commits).toHaveLength(2)
    expect(stub.commits[1]).toEqual({ section: 'general', payload: { title: 'Retry me' } })
  })
})
