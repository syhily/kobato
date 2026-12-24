import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin'
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin'
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { BLUR_COMMAND, FOCUS_COMMAND } from 'lexical'

import type { CorePluginEntry } from './core-plugin-list'

import InklingErrorBoundary from '../components/InklingErrorBoundary'
import DragDropPastePlugin from './DragDropPastePlugin'
import { ExternalControlPlugin } from './ExternalControlPlugin'
import FloatingToolbarPlugin from './FloatingToolbarPlugin'
import FocusModePlugin from './FocusModePlugin'
import InklingAutoLinkPlugin from './InklingAutoLinkPlugin'
import InklingBehaviourPlugin from './InklingBehaviourPlugin'
import { InklingEditorEventPlugin } from './InklingEditorEventPlugin'
import MarkdownPastePlugin from './MarkdownPastePlugin'
import MarkdownShortcutPlugin from './MarkdownShortcutPlugin'
import TKPlugin from './TKPlugin'

export const CARDLESS_CORE_PLUGINS: readonly CorePluginEntry[] = [
  {
    key: 'rich-text',
    render: (scope) => (
      <RichTextPlugin
        contentEditable={
          <div ref={scope.contentEditableRef} data-inkling="editor">
            <ContentEditable className={scope.contentEditableClassName} readOnly={scope.readOnly} />
          </div>
        }
        ErrorBoundary={InklingErrorBoundary}
        placeholder={scope.placeholder}
      />
    ),
  },
  { key: 'link', render: () => <LinkPlugin /> },

  { key: 'autolink', render: () => <InklingAutoLinkPlugin /> },
  {
    key: 'on-change',
    render: (scope) => (
      <OnChangePlugin
        ignoreHistoryMergeTagChange={false}
        ignoreSelectionChange={true}
        onChange={scope.onEditorChange}
      />
    ),
  },
  {
    key: 'history',
    when: (scope) => !scope.isCollabActive,
    render: (scope) => <HistoryPlugin externalHistoryState={scope.historyState} />,
  },
  {
    key: 'behaviour',
    render: (scope) => (
      <InklingBehaviourPlugin
        containerElem={scope.containerElem}
        cursorDidExitAtTop={scope.cursorDidExitAtTop}
        isNested={scope.isNested}
        alignment={scope.alignment}
      />
    ),
  },
  {
    key: 'markdown-shortcut',
    render: (scope) => <MarkdownShortcutPlugin transformers={scope.markdownTransformers} />,
  },
  {
    key: 'floating-toolbar',
    when: (scope) => scope.floatingAnchorElem !== null,

    render: ({ floatingAnchorElem, hiddenFormats, isSnippetsEnabled, alignment }) =>
      floatingAnchorElem ? (
        <FloatingToolbarPlugin
          anchorElem={floatingAnchorElem}
          hiddenFormats={hiddenFormats}
          isAlignmentEnabled={alignment === true}
          isSnippetsEnabled={isSnippetsEnabled}
        />
      ) : null,
  },
  { key: 'drag-drop-paste', render: () => <DragDropPastePlugin /> },
  {
    key: 'external-control',
    when: (scope) => scope.registerAPI !== undefined,
    render: ({ registerAPI }) => (registerAPI ? <ExternalControlPlugin registerAPI={registerAPI} /> : null),
  },
  {
    key: 'editor-event-blur',
    when: (scope) => scope.onBlur !== undefined,
    render: ({ onBlur }) => (onBlur ? <InklingEditorEventPlugin command={BLUR_COMMAND} onEvent={onBlur} /> : null),
  },
  {
    key: 'editor-event-focus',
    when: (scope) => scope.onFocus !== undefined,
    render: ({ onFocus }) => (onFocus ? <InklingEditorEventPlugin command={FOCUS_COMMAND} onEvent={onFocus} /> : null),
  },
  { key: 'markdown-paste', render: () => <MarkdownPastePlugin /> },
  {
    key: 'tk',
    when: (scope) => scope.isTKEnabled === true,
    render: () => <TKPlugin />,
  },
  {
    key: 'focus-mode',

    when: (scope) => scope.focusMode === true,
    render: () => <FocusModePlugin />,
  },
]
