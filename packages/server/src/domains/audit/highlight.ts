import { SHIKI_THEMES, createShikiHighlighter } from '@kobato/server/infra/lexical/shiki'
import { createPromiseMemo } from '@kobato/server/infra/memo'

const getHighlighter = createPromiseMemo(() => createShikiHighlighter())

export async function highlightAuditLogDetails(
  details: Record<string, unknown> | null,
  loadHighlighter: typeof getHighlighter = getHighlighter,
): Promise<string | null> {
  if (!details) {
    return null
  }
  const json = JSON.stringify(details, null, 2)
  try {
    const highlighter = await loadHighlighter()
    return highlighter.codeToHtml(json, {
      lang: 'json',
      themes: SHIKI_THEMES,
      defaultColor: false,
    })
  } catch {
    return null
  }
}
