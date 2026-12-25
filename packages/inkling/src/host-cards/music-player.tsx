import { MUSIC_PLAYER_NODE_TYPE } from '@kobato/api/floor/lexical/node-whitelist'
import { isSafeUrl } from '@kobato/api/floor/sanitize/url-policy'
import {
  hasMusicPlayerMeta,
  MUSIC_PLAYER_CARD_CLASSES,
  MUSIC_PLAYER_CARD_PROPERTIES,
  type MusicPlayerCardMeta,
  renderMusicPlayerCard,
} from '@kobato/document/headless/cards/music-player'
import { generateDecoratorNode } from '@kobato/document/nodes/base/generate-decorator-node'
import { defineCard } from '@kobato/document/nodes/cards/host-cards'
import { CardActionToolbar, type CardToolbarItem } from '@kobato/inkling/components/ui/CardActionToolbar'
import { useCardChrome } from '@kobato/inkling/hooks/useCardChrome'
import { useCardPicker } from '@kobato/inkling/hooks/useCardPicker'
import { inklingHostCardMatches } from '@kobato/inkling/host-cards/menu-matches'
import { DELETE_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { MusicPlayerCard } from '@kobato/sdk/cards/music-player/music-player'
import { useInklingI18n, type InklingTranslate } from '@kobato/sdk/context/InklingHostContext'
import { Music2Icon } from 'lucide-react'

export const BaseMusicPlayerNode = class extends generateDecoratorNode({
  nodeType: MUSIC_PLAYER_NODE_TYPE,
  properties: MUSIC_PLAYER_CARD_PROPERTIES,
  defaultRenderFn: renderMusicPlayerCard,
}) {}

export type MusicPlayerCardNode = InstanceType<typeof BaseMusicPlayerNode>

export function isMusicPlayerCardNode(node: unknown): node is MusicPlayerCardNode {
  return node instanceof BaseMusicPlayerNode
}

export function musicCardToolbarItems(
  {
    onReplace,
    onRemove,
  }: {
    onReplace: () => void
    onRemove: () => void
  },
  t: InklingTranslate,
): CardToolbarItem[] {
  return [
    {
      kind: 'custom',
      icon: 'replace',
      label: t('admin.editor.cards.music.replace'),
      dataTestId: 'replace-music-track',
      onClick: (event) => {
        event.stopPropagation()
        onReplace()
      },
    },
    {
      kind: 'custom',
      icon: 'trash',
      label: t('admin.editor.cards.music.remove'),
      dataTestId: 'remove-music-card',
      onClick: (event) => {
        event.stopPropagation()
        onRemove()
      },
    },
  ]
}

export function MusicPlayerCardComponent({ meta, nodeKey }: { meta: MusicPlayerCardMeta; nodeKey: string }) {
  const { t } = useInklingI18n()
  const picker = useCardPicker()
  const { editor } = useCardChrome(nodeKey, isMusicPlayerCardNode)

  if (!hasMusicPlayerMeta(meta)) {
    const label =
      meta.playerId === ''
        ? t('admin.editor.cards.music.placeholder')
        : t('admin.editor.cards.music.placeholderResolved', { playerId: meta.playerId })
    return (
      <div className={MUSIC_PLAYER_CARD_CLASSES.wrapper}>
        <button
          type="button"
          className="flex h-20 w-full items-center justify-center rounded-md border border-dashed border-border text-sm text-subtle-foreground transition hover:border-primary/60 hover:text-foreground"
          onClick={(event) => {
            event.stopPropagation()
            picker.open(nodeKey)
          }}
        >
          {label}
        </button>
      </div>
    )
  }
  return (
    <>
      <div className={MUSIC_PLAYER_CARD_CLASSES.wrapper}>
        <MusicPlayerCard
          artist={meta.artist}
          cover={isSafeUrl(meta.cover) ? meta.cover : undefined}
          lrc={meta.lyric || undefined}
          name={meta.name}
          url={isSafeUrl(meta.audioUrl) ? meta.audioUrl : ''}
        />
      </div>
      <CardActionToolbar
        nodeKey={nodeKey}
        items={musicCardToolbarItems(
          {
            onReplace: () => picker.open(nodeKey),
            onRemove: () => {
              editor.dispatchCommand(DELETE_CARD_COMMAND, { cardKey: nodeKey })
            },
          },
          t,
        )}
      />
    </>
  )
}

export const musicPlayerCard = defineCard({
  nodeType: MUSIC_PLAYER_NODE_TYPE,
  baseNode: BaseMusicPlayerNode,
  decorateTarget: { width: 'regular' },
  insert: {},
  menu: [
    {
      label: 'Music player',
      labelKey: 'host.music-player',
      desc: 'Embed a song from the music library',
      icon: Music2Icon,
      command: 'insert',
      insertParams: {},
      matches: [...inklingHostCardMatches.musicPlayer],
      priority: 19,
    },
  ],
  toolbarLabel: MUSIC_PLAYER_NODE_TYPE,
  render(node) {
    const meta: MusicPlayerCardMeta = {
      playerId: node.playerId,
      name: node.name,
      artist: node.artist,
      cover: node.cover,
      audioUrl: node.audioUrl,
      lyric: node.lyric,
    }
    return <MusicPlayerCardComponent meta={meta} nodeKey={node.getKey()} />
  },
})
