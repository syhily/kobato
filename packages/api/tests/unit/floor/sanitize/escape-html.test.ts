import { escapeHtml } from '@kobato/api/floor/sanitize/escape-html'
import { describe, expect, it } from 'vitest'

describe('escapeHtml', () => {
  it('escapes all five HTML-significant characters including single quotes for attribute safety', () => {
    expect(escapeHtml('&<>"\'')).toBe('&amp;&lt;&gt;&quot;&#39;')
  })

  it('escapes a mixed string and handles empty input', () => {
    expect(escapeHtml('<div class="test">It\'s & </div>')).toBe(
      '&lt;div class=&quot;test&quot;&gt;It&#39;s &amp; &lt;/div&gt;',
    )
    expect(escapeHtml('')).toBe('')
  })
})
