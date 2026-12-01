import '@kobato/inkling/register-card-decorate-adapter'
import '@kobato/inkling/styles/index.css'
import '@/ui/styles/inkling-editor.css'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'

import InklingEditor from '@kobato/inkling/components/InklingEditor'
import InklingHostComposer from '@kobato/inkling/components/InklingHostComposer'
import { blockQuoteAsideCycle } from '@kobato/inkling/hooks/block-quote-aside-cycle'
import { useEditorSurface } from '@kobato/inkling/hooks/use-editor-surface'
import { FocusIcon } from 'lucide-react'
import { type ReactNode, useEffect, useMemo } from 'react'

import { Button } from '@/ui/design/components/button'
import { InklingHostBridge } from '@/ui/design/components/InklingHostBridge'
import { useI18n } from '@/ui/design/lib/I18nProvider'
import { useHydrated } from '@/ui/design/lib/use-hydrated'
import { registerKobatoImageInsertCommands } from '@/ui/editor/image-insert-override'
import { makePageEditorCardConfig } from '@/ui/editor/page-editor-card-config'
import { PAGE_EDITOR_NODES } from '@/ui/editor/page-editor-nodes'
import { pageEditorFileUploader } from '@/ui/editor/page-editor-upload'
import { useFocusModePreference } from '@/ui/editor/use-focus-mode'
import { useKobatoInklingLabels } from '@/ui/shared/use-inkling-labels'
export interface PageBodyEditorProps {
  initialBody: LexicalEditorState
  bodyKey: string
  onBodyChange: (body: LexicalEditorState) => void
  disabled?: boolean
  header?: ReactNode
}

export function PageBodyEditor(props: PageBodyEditorProps) {
  const { t } = useI18n()
  const hydrated = useHydrated()
  if (!hydrated) {
    return (
      <div className="kobato-page-editor relative flex min-h-0 w-full min-w-0 flex-1 flex-col">
        <div data-kobato-editor-scroll="" className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
          {props.header}
          <div className="flex items-center justify-center p-4 py-24 text-sm text-muted-foreground">
            {t('admin.editor.body.loading')}
          </div>
        </div>
      </div>
    )
  }
  return <PageBodyEditorClient {...props} />
}

function PageBodyEditorClient({ initialBody, bodyKey, onBodyChange, disabled, header }: PageBodyEditorProps) {
  const { t, localizeMessage } = useI18n()
  const inklingLabels = useKobatoInklingLabels()
  const cardConfig = useMemo(() => makePageEditorCardConfig(t, localizeMessage), [t, localizeMessage])
  const [focusMode, toggleFocusMode] = useFocusModePreference()
  const { editorInstance, registerAPI, mountedInitialState, handleChange } = useEditorSurface({
    initialBody,
    bodyKey,
    onBodyChange,
  })

  useEffect(() => {
    if (editorInstance === null) {
      return
    }
    return registerKobatoImageInsertCommands(editorInstance)
  }, [editorInstance])

  return (
    <div
      className="kobato-page-editor relative flex min-h-0 w-full min-w-0 flex-1 flex-col"
      onKeyDownCapture={blockQuoteAsideCycle}
    >
      <div data-kobato-editor-scroll="" className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        {header}
        <InklingHostBridge>
          <InklingHostComposer
            nodes={PAGE_EDITOR_NODES}
            initialEditorState={mountedInitialState}
            labels={inklingLabels}
            fileUploader={pageEditorFileUploader}
            cardConfig={cardConfig}
            dragScrollContainerSelector="[data-kobato-editor-scroll]"
          >
            <InklingEditor
              readOnly={disabled === true}
              focusMode={focusMode}
              registerAPI={registerAPI}
              onChange={handleChange}
              placeholderText={t('admin.editor.body.placeholder')}
              contentEditableClassName="typeset typeset-post"
            />
          </InklingHostComposer>
        </InklingHostBridge>
      </div>
      <div className="absolute right-3 bottom-3 z-30">
        <Button
          type="button"
          variant={focusMode ? 'secondary' : 'outline'}
          size="icon"
          title={focusMode ? t('admin.editor.focus.off') : t('admin.editor.focus.on')}
          aria-pressed={focusMode}
          onClick={toggleFocusMode}
        >
          <FocusIcon />
        </Button>
      </div>
    </div>
  )
}
