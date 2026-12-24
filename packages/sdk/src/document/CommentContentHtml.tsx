import { sanitizeHtmlString } from '@kobato/api/floor/sanitize/sanitize-html'
import { cn } from '@kobato/sdk/document/cn'
import { useMemo } from 'react'

type StyledVariant = 'body' | 'excerpt' | 'editor'

const VARIANT_CLASSES: Record<StyledVariant, string> = {
  body: 'comment-content typeset typeset-comment wrap-break-word whitespace-normal leading-copy',
  excerpt:
    'comment-content typeset typeset-comment wrap-break-word whitespace-normal line-clamp-3 text-sm leading-snug [&>*]:my-0!',
  editor: 'comment-content typeset typeset-comment min-h-24 px-3 py-2',
}

export interface CommentContentHtmlProps {
  content: string | null
  variant?: StyledVariant | 'plain'
  className?: string
}

export function CommentContentHtml({ content, className, variant = 'body' }: CommentContentHtmlProps) {
  const clean = useMemo(() => sanitizeHtmlString(content ?? '', 'comment'), [content])
  return (
    <div
      className={variant === 'plain' ? className : cn(VARIANT_CLASSES[variant], className)}
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  )
}
