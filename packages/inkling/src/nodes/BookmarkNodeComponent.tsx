import type { BookmarkNodeInstance } from '@kobato/document/nodes/BookmarkNode'

import { $isBookmarkNode } from '@kobato/document/nodes/base/nodes/bookmark/BookmarkNode'
import { CardActionToolbar } from '@kobato/inkling/components/ui/CardActionToolbar'
import { BookmarkCard } from '@kobato/inkling/components/ui/cards/BookmarkCard'
import { useCardIsSelected } from '@kobato/inkling/context/CardSelectionStoreContext'
import {
  useInklingLinkingSettings,
  useInklingSnippetSettings,
} from '@kobato/inkling/context/InklingHostIntegrationContext'
import { useBookmarkMetadata } from '@kobato/inkling/hooks/useBookmarkMetadata'
import { useCardChrome } from '@kobato/inkling/hooks/useCardChrome'
import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import { $replaceCardWithParagraph } from '@kobato/inkling/plugins/behaviour/card-removal'
import trackEvent from '@kobato/inkling/utils/analytics'
import { isInternalUrl } from '@kobato/inkling/utils/is-internal-url'
import { $createLinkNode } from '@lexical/link'
import { $createTextNode, type EditorState, type LexicalEditor, type NodeKey } from 'lexical'
import { useCallback, useEffect, useEffectEvent, useState } from 'react'
interface BookmarkNodeComponentProps {
  author?: string
  nodeKey: NodeKey
  url: string
  icon?: string
  title?: string
  description?: string
  publisher?: string
  thumbnail?: string
  captionEditor: LexicalEditor | null
  captionEditorInitialState: EditorState | undefined
  createdWithUrl?: boolean
}

export function BookmarkNodeComponent({
  author,
  nodeKey,
  url,
  icon,
  title,
  description,
  publisher,
  thumbnail,
  captionEditor,
  captionEditorInitialState,
  createdWithUrl,
}: BookmarkNodeComponentProps) {
  const { editor } = useCardChrome(nodeKey, $isBookmarkNode)
  const { fetchEmbed, siteUrl, searchLinks } = useInklingLinkingSettings()
  const { createSnippet } = useInklingSnippetSettings()
  const labels = useInklingLabels()

  const isSelected = useCardIsSelected(nodeKey)
  const [urlInputValue, setUrlInputValue] = useState<string>(url)
  const { loading, urlError, clearUrlError, submitUrl, fetchInitialMetadata } = useBookmarkMetadata({
    editor,
    nodeKey,
    fetchEmbed,
  })

  const handleUrlChange = (value: string): void => {
    setUrlInputValue(value)
  }

  const handleUrlSubmit = (href: string, type?: string): void => {
    if (type === 'internal' || type === 'default') {
      trackEvent('Link dropdown: Internal link chosen', {
        context: 'bookmark',
        fromLatest: type === 'default',
      })
    }
    if (type === 'url') {
      const target = isInternalUrl(href, siteUrl ?? '') ? 'internal' : 'external'
      trackEvent('Link dropdown: URL entered', { context: 'bookmark', target })
    }

    void submitUrl(href)
  }

  const handleRetry = (): void => {
    clearUrlError()
  }

  const handlePasteAsLink = useCallback(() => {
    editor.update(() => {
      $replaceCardWithParagraph(nodeKey, {
        content: $createLinkNode(urlInputValue).append($createTextNode(urlInputValue)),
      })
    })
  }, [editor, nodeKey, urlInputValue])

  const handleClose = useCallback(() => {
    editor.update(() => {
      $replaceCardWithParagraph(nodeKey, { reuseEmptySibling: true })
    })
  }, [editor, nodeKey])

  const initializeMetadata = useEffectEvent(() => {
    if (createdWithUrl) {
      fetchInitialMetadata(url).catch(() => {
        handlePasteAsLink()
      })
    }
  })

  useEffect(() => {
    initializeMetadata()
  }, [])

  const searchEnabled = typeof searchLinks === 'function'

  return (
    <>
      <BookmarkCard
        author={author}
        captionEditor={captionEditor}
        captionEditorInitialState={captionEditorInitialState}
        description={description}
        handleClose={handleClose}
        handlePasteAsLink={handlePasteAsLink}
        handleRetry={handleRetry}
        handleUrlChange={handleUrlChange}
        handleUrlSubmit={handleUrlSubmit}
        icon={icon}
        isLoading={loading}
        isSelected={isSelected}
        publisher={publisher}
        thumbnail={thumbnail}
        title={title}
        url={url}
        urlError={urlError}
        urlInputValue={urlInputValue}
        urlPlaceholder={searchEnabled ? labels['bookmark.url.placeholder.search'] : labels['bookmark.url.placeholder']}
      />

      <CardActionToolbar
        hideWhileEditing={false}
        items={[{ kind: 'snippet' }]}
        nodeKey={nodeKey}
        visibleWhen={!!title && !!createSnippet}
      />
    </>
  )
}

export function renderBookmarkCard(node: BookmarkNodeInstance) {
  return (
    <BookmarkNodeComponent
      author={node.author}
      captionEditor={node.__captionEditor}
      captionEditorInitialState={node.__captionEditorInitialState}
      createdWithUrl={node.__createdWithUrl}
      description={node.description}
      icon={node.icon}
      nodeKey={node.getKey()}
      publisher={node.publisher}
      thumbnail={node.thumbnail}
      title={node.title}
      url={node.url}
    />
  )
}
