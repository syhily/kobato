import { makeTranslator } from '@kobato/api/tests/utils/i18n'
import { onMutationError, onMutationSuccess, toastApiError } from '@kobato/sdk/document/toast-api-error'
import { ORPCError } from '@orpc/client'
import { toast, type ToastT } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const tZhCN = makeTranslator('zh-CN')
const tEnUS = makeTranslator('en-US')

function toastsOf(type: 'error' | 'success'): ToastT[] {
  return toast
    .getToasts()
    .filter((entry): entry is ToastT => 'title' in entry)
    .filter((t) => t.type === type)
}

function lastOf(type: 'error' | 'success') {
  const items = toastsOf(type)
  return items[items.length - 1]
}

describe('onMutationSuccess', () => {
  beforeEach(() => {
    toast.dismiss()
  })

  it('returns an onSuccess handler that toasts the translated title', () => {
    onMutationSuccess('admin.tags.form.saved', tZhCN)({ tag: { id: 't1' } }, {})
    expect(lastOf('success')?.title).toBe('标签已保存')
  })

  it('translates the same id for another locale', () => {
    onMutationSuccess('admin.users.ops.resetSent', tEnUS)(undefined, {})
    expect(lastOf('success')?.title).toBe('Reset email sent')
  })

  it('fills ICU params of the title', () => {
    onMutationSuccess('admin.users.ops.approveAll', tZhCN, undefined, { count: 3 })(undefined, {})
    expect(lastOf('success')?.title).toBe('通过全部待审 (3)')
  })

  it('runs then after the toast with the handler arguments', () => {
    let toastCountAtCallback = -1
    const then = vi.fn(() => {
      toastCountAtCallback = toastsOf('success').length
    })
    const data = { tag: { id: 't1' } }
    const variables = { id: 't1' }
    onMutationSuccess<{ tag: { id: string } }, { id: string }>('admin.tags.form.saved', tZhCN, then)(data, variables)
    expect(then).toHaveBeenCalledWith(data, variables)
    expect(toastCountAtCallback).toBe(1)
  })

  it('returns void from the handler when no then is given', () => {
    const outcome = onMutationSuccess('admin.tags.form.saved', tZhCN)({ tag: { id: 't1' } }, { id: 't1' })
    expect(outcome).toBeUndefined()
    expect(toastsOf('success')).toHaveLength(1)
  })
})

describe('onMutationError', () => {
  beforeEach(() => {
    toast.dismiss()
  })

  it('returns an onError handler that toasts the translated title through toastApiError', () => {
    const onError = onMutationError('admin.toast.saveFailed', tZhCN)
    onError(new Error('服务器内部错误'))
    expect(lastOf('error')).toMatchObject({ title: '保存失败', description: '服务器内部错误' })
  })

  it('translates the same id for another locale', () => {
    onMutationError('admin.toast.saveFailed', tEnUS)(new Error('boom'))
    expect(lastOf('error')).toMatchObject({ title: 'Save failed', description: 'boom' })
  })

  it('fills ICU params of the title', () => {
    onMutationError('admin.toast.listLoadFailed', tZhCN, { noun: tZhCN('admin.list.noun.tags') })('boom')
    expect(lastOf('error')).toMatchObject({ title: '加载标签列表失败', description: 'boom' })
  })
})

describe('toastApiError', () => {
  beforeEach(() => {
    toast.dismiss()
  })

  it('prefers the `{ error: { message } }` wire body over everything else', () => {
    toastApiError({ error: { message: '存储后端不可用' } }, 'admin.toast.uploadFailed', tZhCN)
    expect(lastOf('error')).toMatchObject({ title: '上传失败', description: '存储后端不可用' })
  })

  it('uses the Error message as description for oRPC/HTTP rejections', () => {
    toastApiError(new Error('请求过于频繁，请稍后再试。'), 'admin.toast.operationFailed', tZhCN)
    expect(lastOf('error')).toMatchObject({ title: '操作失败', description: '请求过于频繁，请稍后再试。' })
  })

  it('uses the Error message as description for network failures', () => {
    toastApiError(new TypeError('Failed to fetch'), 'admin.toast.listLoadFailed', tEnUS, {
      noun: tEnUS('admin.list.noun.users'),
    })
    expect(lastOf('error')).toMatchObject({ title: 'Failed to load the users list', description: 'Failed to fetch' })
  })

  it('uses a bare string as description', () => {
    toastApiError('磁盘已满', 'admin.toast.restoreFailed', tZhCN)
    expect(lastOf('error')).toMatchObject({ title: '还原失败', description: '磁盘已满' })
  })

  it('renders title only for unknown shapes', () => {
    toastApiError(undefined, 'admin.toast.saveFailed', tZhCN)
    toastApiError(null, 'admin.toast.saveFailed', tZhCN)
    toastApiError(42, 'admin.toast.saveFailed', tZhCN)
    toastApiError({ code: 'E123' }, 'admin.toast.saveFailed', tZhCN)
    expect(toastsOf('error')).toHaveLength(4)
    for (const t of toastsOf('error')) {
      expect(t.title).toBe('保存失败')
      expect(t.description).toBeUndefined()
    }
  })

  it('treats empty messages as no description', () => {
    const emptyError = new Error('placeholder')
    emptyError.message = ''
    toastApiError(emptyError, 'admin.toast.saveFailed', tZhCN)
    toastApiError('', 'admin.toast.saveFailed', tZhCN)
    expect(toastsOf('error')).toHaveLength(2)
    for (const t of toastsOf('error')) {
      expect(t.title).toBe('保存失败')
      expect(t.description).toBeUndefined()
    }
  })

  it('never promotes err.message into the title', () => {
    toastApiError(new Error('boom'), 'admin.toast.deleteFailed', tZhCN)
    expect(toastsOf('error')[0]?.title).toBe('删除失败')
  })

  it('never retranslates the server description — only the title is localized', () => {
    toastApiError(new Error('保存失败'), 'admin.toast.saveFailed', tEnUS)
    expect(lastOf('error')).toMatchObject({ title: 'Save failed', description: '保存失败' })
  })

  it('toasts a descriptor ORPCError message verbatim — issues are folded server-side', () => {
    const err = new ORPCError('BAD_REQUEST', {
      message: '设置数据无效：resource.maxAttempts：最大尝试次数不能超过 1000',
      data: {
        descriptor: { messageKey: 'admin.settings.errors.invalid' },
        issues: [
          {
            messageKey: 'admin.settings.rateLimit.error.maxAttempts',
            path: ['resource', 'maxAttempts'],
          },
        ],
      },
    })
    toastApiError(err, 'admin.toast.saveFailed', tZhCN)
    expect(lastOf('error')).toMatchObject({
      title: '保存失败',
      description: '设置数据无效：resource.maxAttempts：最大尝试次数不能超过 1000',
    })
  })

  it('uses a legacy bare-array rejection’s server message as-is (no client folding)', () => {
    const err = new ORPCError('BAD_REQUEST', {
      message: '设置数据无效',
      data: [{ message: '最大尝试次数不能超过 1000', path: ['resource', 'maxAttempts'] }],
    })
    toastApiError(err, 'admin.toast.saveFailed', tZhCN)
    expect(lastOf('error')).toMatchObject({ title: '保存失败', description: '设置数据无效' })
  })

  it('ignores non-issue data payloads', () => {
    const err = new ORPCError('CONFLICT', { message: '存储迁移进行中', data: { retry: true } })
    toastApiError(err, 'admin.toast.saveFailed', tZhCN)
    expect(lastOf('error')).toMatchObject({ title: '保存失败', description: '存储迁移进行中' })
  })
})
