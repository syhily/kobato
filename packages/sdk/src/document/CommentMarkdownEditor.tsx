import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { LucideIcon } from 'lucide-react'

import { cn } from '@kobato/sdk/document/cn'
import {
  applyMarkdownAction,
  MARKDOWN_ACTIONS,
  type MarkdownAction,
} from '@kobato/sdk/document/comment-markdown-insert'
import { CommentContentHtml } from '@kobato/sdk/document/CommentContentHtml'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { toastApiError } from '@kobato/sdk/document/toast-api-error'
import { Button } from '@kobato/sdk/document/ui/button'
import { Skeleton } from '@kobato/sdk/document/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kobato/sdk/document/ui/tabs'
import { Textarea } from '@kobato/sdk/document/ui/textarea'
import { useCommentPreview } from '@kobato/sdk/document/use-comment-preview'
import {
  BoldIcon,
  CodeIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  QuoteIcon,
  SquareCodeIcon,
  StrikethroughIcon,
} from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

const TOOLBAR_ITEMS: Record<MarkdownAction, { icon: LucideIcon; labelId: UiMessageId }> = {
  bold: { icon: BoldIcon, labelId: 'public.comments.toolbarBold' },
  italic: { icon: ItalicIcon, labelId: 'public.comments.toolbarItalic' },
  strikethrough: { icon: StrikethroughIcon, labelId: 'public.comments.toolbarStrikethrough' },
  inlineCode: { icon: CodeIcon, labelId: 'public.comments.toolbarInlineCode' },
  link: { icon: LinkIcon, labelId: 'public.comments.toolbarLink' },
  quote: { icon: QuoteIcon, labelId: 'public.comments.toolbarQuote' },
  unorderedList: { icon: ListIcon, labelId: 'public.comments.toolbarUnorderedList' },
  orderedList: { icon: ListOrderedIcon, labelId: 'public.comments.toolbarOrderedList' },
  codeBlock: { icon: SquareCodeIcon, labelId: 'public.comments.toolbarCodeBlock' },
}

interface CommentMarkdownEditorProps {
  value: string
  onChange: (body: string) => void
  disabled?: boolean
  focusOnMount?: boolean
  id?: string
  ariaLabel: string
  className?: string
  rows?: number
}

type EditorTab = 'write' | 'preview'

function isEditorTab(value: string): value is EditorTab {
  return value === 'write' || value === 'preview'
}

export function CommentMarkdownEditor({
  value,
  onChange,
  disabled,
  focusOnMount,
  id,
  ariaLabel,
  className,
  rows,
}: CommentMarkdownEditorProps) {
  const { t } = useI18n()
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const pendingSelectionRef = useRef<{ start: number; end: number } | null>(null)
  const [tab, setTab] = useState<EditorTab>('write')
  const [previewedBody, setPreviewedBody] = useState<string | null>(null)

  const handlePreviewError = useCallback(
    (error: unknown) => {
      toastApiError(error, 'public.comments.previewFailed', t)
      setTab('write')
    },
    [t],
  )
  const preview = useCommentPreview(value, handlePreviewError)

  useEffect(() => {
    if (focusOnMount === true) {
      textareaRef.current?.focus({ preventScroll: true })
    }
  }, [focusOnMount])

  useLayoutEffect(() => {
    const pending = pendingSelectionRef.current
    if (pending === null) {
      return
    }
    pendingSelectionRef.current = null
    const textarea = textareaRef.current
    if (textarea === null || textarea.value !== value) {
      return
    }
    textarea.focus({ preventScroll: true })
    textarea.setSelectionRange(pending.start, pending.end)
  }, [value])

  const applyAction = (action: MarkdownAction) => {
    const textarea = textareaRef.current
    if (textarea === null) {
      return
    }
    const next = applyMarkdownAction(
      { value, selectionStart: textarea.selectionStart, selectionEnd: textarea.selectionEnd },
      action,
    )
    pendingSelectionRef.current = { start: next.selectionStart, end: next.selectionEnd }
    onChange(next.value)
  }

  const handleTabChange = (next: string) => {
    if (!isEditorTab(next)) {
      return
    }
    if (next === 'preview' && previewedBody !== value) {
      preview.refresh()
      setPreviewedBody(value)
    }
    setTab(next)
  }

  return (
    <div
      className={cn(
        'kobato-comment-editor group/comment-editor',
        'rounded-md border border-border bg-transparent',
        'focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/40',
        className,
      )}
    >
      <Tabs value={tab} onValueChange={handleTabChange} className="gap-0">
        <div className="flex items-center justify-between gap-2 px-2 pt-1.5">
          <div className="flex items-center gap-0.5" data-slot="comment-markdown-toolbar">
            {MARKDOWN_ACTIONS.map((action) => {
              const item = TOOLBAR_ITEMS[action]
              return (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  key={action}
                  aria-label={t(item.labelId)}
                  disabled={disabled === true || tab === 'preview'}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => applyAction(action)}
                >
                  <item.icon data-icon />
                </Button>
              )
            })}
          </div>
          <TabsList className="h-7 shrink-0 text-xs">
            <TabsTrigger value="write" className="px-2 py-0.5">
              {t('public.comments.editorTabWrite')}
            </TabsTrigger>
            <TabsTrigger value="preview" className="px-2 py-0.5">
              {t('public.comments.editorTabPreview')}
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="write">
          <Textarea
            ref={textareaRef}
            data-comment-editor
            id={id}
            aria-label={ariaLabel}
            value={value}
            onChange={(event) => onChange(event.currentTarget.value)}
            disabled={disabled}
            rows={rows ?? 4}
            className="min-h-24 rounded-none border-0 focus-visible:border-transparent focus-visible:shadow-none"
          />
        </TabsContent>
        <TabsContent value="preview">
          {preview.isPending ? (
            <div className="flex flex-col gap-2 px-3 py-2">
              <div className="h-4 w-3/4">
                <Skeleton className="size-full" />
              </div>
              <div className="h-4 w-1/2">
                <Skeleton className="size-full" />
              </div>
            </div>
          ) : (
            <CommentContentHtml content={preview.content} variant="editor" />
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}
