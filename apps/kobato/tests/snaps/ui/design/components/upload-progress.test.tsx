// @vitest-environment happy-dom
import { formatBytes } from '@kobato/api/floor/settings/format'
import { parseFragment, renderToHtml, stableHtml } from '@tests/utils/render'
import { describe, expect, it } from 'vitest'

import { UploadProgress } from '@/ui/design/components/upload-progress'

const sent = formatBytes(4096, { locale: 'zh-CN' })
const total = formatBytes(10240, { locale: 'zh-CN' })
const speed = formatBytes(2048, { locale: 'zh-CN' })

describe('snapshot: UploadProgress', () => {
  it('renders a determinate bar with value and max, the sent-of-total text and the speed label', () => {
    const html = stableHtml(
      renderToHtml(
        <UploadProgress bytesPerSecond={2048} label="backup.zip" percent={40} sentBytes={4096} totalBytes={10240} />,
      ),
    )
    const fragment = parseFragment(html)
    const bar = fragment.querySelector('progress')
    expect(bar).not.toBeNull()
    expect(bar!.getAttribute('max')).toBe('100')
    expect(bar!.getAttribute('value')).toBe('40')
    expect(bar!.getAttribute('aria-label')).toBe('backup.zip')
    expect(fragment.textContent).toContain(`${sent} / ${total}`)
    expect(fragment.textContent).toContain(`${speed}/秒`)
  })

  it('renders an indeterminate bar without a value attribute', () => {
    const html = stableHtml(
      renderToHtml(<UploadProgress bytesPerSecond={null} percent={null} sentBytes={0} totalBytes={10240} />),
    )
    const bar = parseFragment(html).querySelector('progress')
    expect(bar).not.toBeNull()
    expect(bar!.getAttribute('max')).toBe('100')
    expect(bar!.hasAttribute('value')).toBe(false)
  })

  it('omits the speed label when bytesPerSecond is null', () => {
    const html = stableHtml(
      renderToHtml(<UploadProgress bytesPerSecond={null} percent={40} sentBytes={4096} totalBytes={10240} />),
    )
    expect(parseFragment(html).textContent).toContain(`${sent} / ${total}`)
    expect(parseFragment(html).textContent).not.toContain('/秒')
  })

  it('names the bar through aria-label only when a label is given', () => {
    const labelled = parseFragment(
      stableHtml(
        renderToHtml(
          <UploadProgress bytesPerSecond={null} label="backup.zip" percent={40} sentBytes={0} totalBytes={1} />,
        ),
      ),
    ).querySelector('progress')
    expect(labelled!.getAttribute('aria-label')).toBe('backup.zip')

    const unnamed = parseFragment(
      stableHtml(renderToHtml(<UploadProgress bytesPerSecond={null} percent={40} sentBytes={0} totalBytes={1} />)),
    ).querySelector('progress')
    expect(unnamed!.hasAttribute('aria-label')).toBe(false)
  })

  it('never renders a tabindex on the bar', () => {
    const html = stableHtml(
      renderToHtml(
        <UploadProgress bytesPerSecond={null} label="backup.zip" percent={40} sentBytes={0} totalBytes={1} />,
      ),
    )
    expect(parseFragment(html).querySelector('progress[tabindex]')).toBeNull()
    expect(parseFragment(html).querySelector('progress')!.hasAttribute('tabindex')).toBe(false)
  })
})
