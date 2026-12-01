import { orpc } from '@kobato/sdk/browser/client'
import { useCallback, useEffect, useRef, useState } from 'react'

export interface CommentPreviewState {
  content: string | null
  isPending: boolean
  error: unknown
  refresh: () => void
}

export function useCommentPreview(body: string, onError?: (error: unknown) => void): CommentPreviewState {
  const [content, setContent] = useState<string | null>(null)
  const [isPending, setIsPending] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const bodyRef = useRef(body)
  const onErrorRef = useRef(onError)
  const sequenceRef = useRef(0)

  useEffect(() => {
    bodyRef.current = body
    onErrorRef.current = onError
  })

  const refresh = useCallback(() => {
    const sequence = ++sequenceRef.current
    setIsPending(true)
    setError(null)
    void orpc.public.comments.preview({ body: bodyRef.current }).then(
      (result) => {
        if (sequence !== sequenceRef.current) {
          return
        }
        setContent(result.content)
        setIsPending(false)
      },
      (nextError: unknown) => {
        if (sequence !== sequenceRef.current) {
          return
        }
        setError(nextError)
        setIsPending(false)
        onErrorRef.current?.(nextError)
      },
    )
  }, [])

  return { content, isPending, error, refresh }
}
