import type { MathSettings } from '@kobato/inkling/context/InklingHostIntegrationContext'

import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import { resolveMathArtifact } from '@kobato/inkling/nodes/base/nodes/math/math-artifacts'
import { MATH_HTML_CONFIG } from '@kobato/inkling/nodes/base/render-context'
import DOMPurify from 'dompurify'
import { useEffect, useRef, useState } from 'react'
interface MathPreviewState {
  html: string | null
  error: string | null
}

interface MathLivePreviewProps {
  tex?: string
  renderMath?: MathSettings['renderMath']
}

function MathLivePreview({ tex, renderMath }: MathLivePreviewProps) {
  const labels = useInklingLabels()
  const [preview, setPreview] = useState<MathPreviewState>({ html: null, error: null })

  const isRenderable = !!renderMath && !!tex && tex.trim() !== ''
  const [prevRenderable, setPrevRenderable] = useState(isRenderable)
  if (prevRenderable !== isRenderable) {
    setPrevRenderable(isRenderable)
    if (!isRenderable) {
      setPreview({ html: null, error: null })
    }
  }

  useEffect(() => {
    if (!renderMath || !tex || tex.trim() === '') {
      return
    }
    let cancelled = false
    void renderMath({ tex, display: true }).then(
      (result) => {
        if (!cancelled) {
          setPreview({ html: result.svg ?? result.mathml ?? null, error: result.error ?? null })
        }
      },
      () => {
        if (!cancelled) {
          setPreview({ html: null, error: labels['math.previewError'] })
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [tex, renderMath, labels])

  if (renderMath && preview.error) {
    return (
      <div className="px-2 py-1.5 font-sans text-sm text-red" data-inkling-math-preview="error">
        {preview.error}
      </div>
    )
  }

  if (renderMath && preview.html) {
    return (
      <div
        className="px-2 py-1.5"
        data-inkling-math-preview="artifact"
        dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(preview.html, MATH_HTML_CONFIG) }}
      />
    )
  }

  return (
    <pre
      className="rounded-md border border-grey-200 bg-grey-100 px-2 py-1.5 font-mono text-ui-lg leading-9 whitespace-pre-wrap text-grey-900 dark:border-grey-900 dark:bg-grey-950 dark:text-grey-400"
      data-inkling-math-preview="tex"
    >
      <code>{tex}</code>
    </pre>
  )
}

interface MathDisplayProps {
  tex?: string
  mathml?: string
  svg?: string
}

function MathDisplay({ tex, mathml, svg }: MathDisplayProps) {
  const artifact = resolveMathArtifact({ tex: tex ?? '', mathml: mathml ?? '', svg: svg ?? '' })

  if (artifact) {
    return (
      <div
        className="px-2 py-1.5"
        data-inkling-math-display="artifact"
        dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(artifact.html, MATH_HTML_CONFIG) }}
      />
    )
  }

  return (
    <pre className="rounded-md border border-grey-200 bg-grey-100 px-2 py-1.5 font-mono text-ui-lg leading-9 whitespace-pre-wrap text-grey-900 dark:border-grey-900 dark:bg-grey-950 dark:text-grey-400">
      <code>{tex}</code>
    </pre>
  )
}

interface MathCardProps {
  tex?: string
  mathml?: string
  svg?: string
  isEditing?: boolean
  renderMath?: MathSettings['renderMath']
  updateTex?: (value: string) => void
  onEscape?: () => void
}

export function MathCard({ tex, mathml, svg, isEditing, renderMath, updateTex, onEscape }: MathCardProps) {
  const labels = useInklingLabels()
  const texInputRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    texInputRef.current?.focus()
  }, [])

  if (!isEditing) {
    return <MathDisplay mathml={mathml} svg={svg} tex={tex} />
  }

  return (
    <div className="not-inkling-prose flex flex-col gap-2">
      <textarea
        aria-label={labels['aria.mathTexSource']}
        ref={texInputRef}
        className="min-h-20 w-full rounded-md border border-grey-200 bg-grey-100 px-2 py-1.5 font-mono text-ui-lg leading-9 text-grey-900 focus-visible:outline-none dark:border-grey-900 dark:bg-grey-950 dark:text-grey-400"
        data-testid="math-card-tex"
        placeholder={labels['math.tex.placeholder']}
        rows={3}
        value={tex}
        onChange={(event) => updateTex?.(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            onEscape?.()
          }
        }}
      />
      <MathLivePreview renderMath={renderMath} tex={tex} />
    </div>
  )
}
