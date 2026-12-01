import { sanitizeHtml } from '@kobato/document/utils/sanitize-html'
import { LazyCardEditor } from '@kobato/inkling/components/ui/cards/LazyCardEditor'
import { ReadOnlyOverlay } from '@kobato/inkling/components/ui/ReadOnlyOverlay'
import { lazy } from 'react'
const LazyHtmlEditor = lazy(() => import('@kobato/inkling/components/ui/cards/HtmlCard/HtmlEditor'))

function HtmlEditorFallback({ html }: { html?: string }) {
  return (
    <div className="not-inkling-prose min-h-42.5">
      <pre className="px-2 py-chrome-icon font-mono text-ui-lg leading-code whitespace-pre-wrap">{html}</pre>
    </div>
  )
}

export function HtmlCard({
  html,
  updateHtml,
  isEditing,
  darkMode,
}: {
  html?: string
  updateHtml: (value: string) => void
  isEditing?: boolean
  darkMode?: boolean
}) {
  return (
    <>
      {isEditing ? (
        <LazyCardEditor fallback={<HtmlEditorFallback html={html} />}>
          <LazyHtmlEditor darkMode={darkMode} html={html} updateHtml={updateHtml} />
        </LazyCardEditor>
      ) : (
        <div>
          <HtmlDisplay html={html} />
          <ReadOnlyOverlay />
        </div>
      )}
    </>
  )
}

function HtmlDisplay({ html }: { html?: string }) {
  const sanitizedHtml = sanitizeHtml(html, { replaceJS: true })

  return <div dangerouslySetInnerHTML={{ __html: sanitizedHtml }} className="min-h-html-body whitespace-normal"></div>
}
