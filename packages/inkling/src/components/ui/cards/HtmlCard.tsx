import { sanitizeHtml } from '@kobato/document/utils/sanitize-html'
import { lazy } from 'react'

import { ReadOnlyOverlay } from '../ReadOnlyOverlay'
import { LazyCardEditor } from './LazyCardEditor'
const LazyHtmlEditor = lazy(() => import('./HtmlCard/HtmlEditor'))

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
