import '@kobato/inkling/register-card-decorate-adapter'
import type { DecoratorNodeProperty } from '@kobato/document/nodes/base/card-specs'

import { generateDecoratorNode } from '@kobato/document/nodes/base/generate-decorator-node'
import { defineCard } from '@kobato/document/nodes/cards/host-cards'

const musicPlayerProperties = [{ name: 'src', default: '' }] as const satisfies readonly DecoratorNodeProperty[]

const BaseMusicPlayerNode = generateDecoratorNode({
  nodeType: 'musicPlayer',
  properties: musicPlayerProperties,
  defaultRenderFn: (_, context) => {
    const document = context.createDocument()

    const element = document.createElement('div')
    element.className = 'inkling-music-player-card'
    return { element, type: 'outer' as const }
  },
})

function MusicPlayerCard() {
  return (
    <div className="flex h-24 items-center justify-center rounded-md border border-grey-200 bg-grey-50 font-sans text-sm text-grey-600 dark:border-grey-800 dark:bg-grey-900 dark:text-grey-300">
      Music player
    </div>
  )
}

export const musicPlayer = defineCard({
  nodeType: 'musicPlayer',
  baseNode: BaseMusicPlayerNode,
  insert: {},
  menu: [{ label: 'Music', labelKey: 'music', icon: 'audio', command: 'insert', matches: ['music'] }],
  toolbarLabel: 'music-player',
  render: () => <MusicPlayerCard />,
})
