import type { LanguageSupport } from '@codemirror/language'
import type { EditorView } from '@codemirror/view'

import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { javascript } from '@codemirror/lang-javascript'
import { EditorView as CodeMirrorEditorView } from '@codemirror/view'
import InklingUiPrefsContext from '@kobato/inkling/context/InklingUiPrefsContext'
import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import { darkBaseExtensions, lightBaseExtensions } from '@kobato/inkling/utils/codemirror-config'
import CodeMirror from '@uiw/react-codemirror'
import { type ChangeEvent, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
const languageMap = new Map<string, () => LanguageSupport>([
  ['javascript', javascript],
  ['js', javascript],
  ['html', html],
  ['css', css],
])

interface CodeEditorProps {
  code?: string
  language?: string
  updateCode?: (value: string) => void
  updateLanguage?: (value: string) => void
  onEscape?: () => void
}

export function CodeEditor({ code, language, updateCode, updateLanguage, onEscape }: CodeEditorProps) {
  const [showLanguage, setShowLanguage] = useState(true)
  const { darkMode } = useContext(InklingUiPrefsContext)
  const labels = useInklingLabels()
  const viewRef = useRef<EditorView | null>(null)
  const codeRef = useRef(code)

  useEffect(() => {
    codeRef.current = code
  }, [code])

  useEffect(() => {
    const onMouseMove = () => {
      setShowLanguage(true)
    }

    window.addEventListener('mousemove', onMouseMove)

    return () => {
      window.removeEventListener('mousemove', onMouseMove)
    }
  }, [])

  useEffect(() => {
    return () => {
      const view = viewRef.current
      if (view && updateCode) {
        const value = view.state.doc.toString()
        if (value !== codeRef.current) {
          updateCode(value)
        }
      }
    }
  }, [updateCode])

  const onChange = useCallback(
    (value: string) => {
      setShowLanguage(false)
      updateCode?.(value)
    },
    [updateCode],
  )

  const onCreateEditor = useCallback((view: EditorView) => {
    viewRef.current = view
    view.focus()
  }, [])

  const onLanguageChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      updateLanguage?.(event.target.value)
    },
    [updateLanguage],
  )

  const extensions = useMemo(() => {
    const base = darkMode ? darkBaseExtensions : lightBaseExtensions
    const highlighter = languageMap.get((language ?? '').toLowerCase().trim())
    const escapeHandler = CodeMirrorEditorView.domEventHandlers({
      keydown: (event: Event, _view: EditorView) => {
        if (event instanceof KeyboardEvent && event.key === 'Escape') {
          onEscape?.()
          return true
        }
        return false
      },
    })
    return highlighter ? [...base, highlighter(), escapeHandler] : [...base, escapeHandler]
  }, [darkMode, language, onEscape])

  return (
    <div className="not-inkling-prose min-h-42.5">
      <CodeMirror
        basicSetup={false}
        extensions={extensions}
        value={code}
        onChange={onChange}
        onCreateEditor={onCreateEditor}
      />
      <input
        aria-label={labels['aria.codeblockLanguage']}
        className={`absolute top-1.5 right-1.5 z-999 w-1/5 rounded-md border border-grey-300 px-2 py-1 font-sans text-ui-sm leading-4 text-grey-900 transition-opacity focus-visible:outline-none dark:border-grey-900 dark:text-grey-400 ${showLanguage ? 'opacity-100' : 'opacity-0'}`}
        data-testid="code-card-language"
        placeholder={labels['codeblock.language.placeholder']}
        type="text"
        value={language}
        onChange={onLanguageChange}
      />
    </div>
  )
}
