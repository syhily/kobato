import { sanitizeHtmlString } from '@kobato/api/floor/sanitize/sanitize-html'
import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'
import { useMemo } from 'react'

const commentContentHtmlVariants = cva('comment-content typeset typeset-comment wrap-break-word whitespace-normal', {
  variants: {
    variant: {
      body: 'leading-copy',
      excerpt: 'line-clamp-3 text-sm leading-snug [&>*]:my-0!',
      editor: 'min-h-24 px-3 py-2',
    },
  },
  defaultVariants: {
    variant: 'body',
  },
})

export interface CommentContentHtmlProps extends VariantProps<typeof commentContentHtmlVariants> {
  content: string | null
  className?: string
}

export function CommentContentHtml({ content, className, variant }: CommentContentHtmlProps) {
  const clean = useMemo(() => sanitizeHtmlString(content ?? '', 'comment'), [content])
  return (
    <div
      className={cn(commentContentHtmlVariants({ variant }), className)}
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  )
}
