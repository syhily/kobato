import { sanitizeHtmlString } from '@kobato/api/floor/sanitize/sanitize-html'
import { useMemo } from 'react'

export function CommentContentHtml({ content, className }: { content: string | null; className?: string }) {
  const clean = useMemo(() => sanitizeHtmlString(content ?? '', 'comment'), [content])
  return <div className={className} dangerouslySetInnerHTML={{ __html: clean }} />
}
