import type { LinkingSettings, ListOptionItem } from '@kobato/document/types/host-integration-config'

import { AtLinkNode, AtLinkSearchNode } from '@kobato/document/nodes/base/nodes/at-link/index'
import { AtLinkResultsPopup } from '@kobato/inkling/components/ui/AtLinkResultsPopup'
import Portal from '@kobato/inkling/components/ui/Portal'
import { useInklingLinkingSettings } from '@kobato/inkling/context/InklingHostIntegrationContext'
import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import { useSearchLinks, type ListOptionSection } from '@kobato/inkling/hooks/useSearchLinks'
import {
  $commitAtLinkSelection,
  $removeAtLink,
  registerAtLinkGuards,
  registerAtLinkInsertion,
  registerAtLinkNodeTransform,
  registerAtLinkSession,
  type AtLinkSessionSnapshot,
} from '@kobato/inkling/plugins/behaviour/at-link'
import trackEvent from '@kobato/inkling/utils/analytics'
import { isInternalUrl } from '@kobato/inkling/utils/is-internal-url'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useCallback, useEffect, useMemo, useState } from 'react'
function noResultOptions(noResultsLabel: string): ListOptionSection[] {
  return [
    {
      label: noResultsLabel,
      items: [],
    },
  ]
}

interface AtLinkPluginProps {
  searchLinks: NonNullable<LinkingSettings['searchLinks']>
  siteUrl?: LinkingSettings['siteUrl']
}

export const InklingAtLinkPlugin = ({ searchLinks, siteUrl }: AtLinkPluginProps) => {
  const [editor] = useLexicalComposerContext()
  const labels = useInklingLabels()
  const [{ focusedNode, query }, setSession] = useState<AtLinkSessionSnapshot>({
    focusedNode: null,
    query: '',
  })
  const searchOptions = useMemo(
    () => ({ noResultOptions: () => noResultOptions(labels['search.noResults']) }),
    [labels],
  )
  const { isSearching, listOptions } = useSearchLinks(query, searchLinks, searchOptions)

  useEffect(() => registerAtLinkInsertion(editor), [editor])

  useEffect(() => registerAtLinkSession(editor, { onSessionChange: setSession }), [editor])

  useEffect(() => registerAtLinkGuards(editor), [editor])
  useEffect(() => registerAtLinkNodeTransform(editor), [editor])

  const onItemSelect = useCallback(
    (item?: ListOptionItem) => {
      editor.update(() => {
        if (!item?.value || !focusedNode) {
          if (focusedNode) {
            $removeAtLink(focusedNode, { focus: true })
          }
          return
        }

        const committed = $commitAtLinkSelection(focusedNode, { label: item.label, value: item.value })
        if (!committed) {
          return
        }

        if (item.type === 'internal' || item.type === 'default') {
          trackEvent('Link dropdown: Internal link chosen', {
            context: 'at-link',
            fromLatest: item.type === 'default',
            isBookmark: committed.isBookmark,
          })
        } else {
          const linkTarget = isInternalUrl(item.value, siteUrl) ? 'internal' : 'external'
          trackEvent('Link dropdown: URL entered', {
            context: 'at-link',
            target: linkTarget,
            isBookmark: committed.isBookmark,
          })
        }
      })
    },
    [editor, focusedNode, siteUrl],
  )

  if (!focusedNode) {
    return null
  }

  return (
    <Portal data-testid="at-link-popup">
      <AtLinkResultsPopup
        atLinkNode={focusedNode}
        isSearching={isSearching}
        listOptions={listOptions}
        query={query}
        onSelect={onItemSelect}
      />
    </Portal>
  )
}

export const AtLinkPlugin = () => {
  const { searchLinks, siteUrl } = useInklingLinkingSettings()
  const [editor] = useLexicalComposerContext()
  if (typeof searchLinks !== 'function') {
    return null
  }

  if (!editor.hasNodes([AtLinkNode, AtLinkSearchNode])) {
    return null
  }

  return <InklingAtLinkPlugin searchLinks={searchLinks} siteUrl={siteUrl} />
}

export default AtLinkPlugin
