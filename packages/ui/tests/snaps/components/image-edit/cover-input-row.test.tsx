import { CoverInputRow } from '@kobato/ui/components/image-edit/CoverInputRow'
import { renderToHtml, stableHtml } from '@kobato/ui/tests/utils/render'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@kobato/ui/components/image-edit/UploadImageDialog', () => ({ UploadImageDialog: () => null }))

describe('CoverInputRow — upload gating', () => {
  it('keeps the upload trigger enabled whenever a kind is supplied (no S3 toggle)', () => {
    const html = stableHtml(
      renderToHtml(
        <CoverInputRow
          label="封面"
          htmlFor="cover"
          value=""
          onChange={() => undefined}
          uploadKind={{ kind: 'category', slug: 'my-slug' }}
        />,
      ),
    )
    expect(html).toContain('点击上传')
    expect(html).not.toContain('S3 上传未开启')
    expect(html).not.toContain('请到 /admin/settings/assets 启用')
  })

  it('disables the upload trigger only when no kind is supplied', () => {
    const html = stableHtml(
      renderToHtml(
        <CoverInputRow label="封面" htmlFor="cover" value="" onChange={() => undefined} uploadKind={null} />,
      ),
    )
    expect(html).toContain('请先填写 slug / host 后再上传')
    expect(html).toContain('disabled')
  })
})
