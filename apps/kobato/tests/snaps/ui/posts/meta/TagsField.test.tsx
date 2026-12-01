import { renderToHtml, stableHtml } from '@kobato/ui/tests/utils/render'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { describe, expect, it, vi } from 'vitest'

import { TagsField } from '@/ui/posts/meta/TagsField'

const queryMocks = typedQueryMocks()

queryMocks.query = {
  data: [
    { id: '1', name: 'React' },
    { id: '2', name: 'TypeScript' },
  ],
  isLoading: false,
  error: null,
  isPending: false,
  isFetching: false,
  isError: false,
  refetch: vi.fn(),
}

describe('ui/admin/posts/meta/TagsField', () => {
  it('renders the input and existing tag badges', () => {
    const html = stableHtml(renderToHtml(<TagsField values={['React']} onChange={() => undefined} />))
    expect(html).toContain('React')
    expect(html).toContain('输入标签名称，按回车添加')
  })
})
