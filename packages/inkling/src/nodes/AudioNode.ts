import type { AudioNodeDataset } from '@kobato/inkling/nodes/cards/card-commands'

import { assembleCardNodeOnce } from '@kobato/inkling/nodes/assemble-card-node'
import { audioDeclaration } from '@kobato/inkling/nodes/cards/audio.declaration'
export { $isAudioNode } from '@kobato/inkling/nodes/base/nodes/audio/AudioNode'
export type { SerializedAudioNode } from '@kobato/inkling/nodes/base/nodes/audio/AudioNode'
export { INSERT_AUDIO_COMMAND } from '@kobato/inkling/nodes/cards/card-commands'
export type { AudioNodeDataset } from '@kobato/inkling/nodes/cards/card-commands'

export const AudioNode = assembleCardNodeOnce(audioDeclaration)
export type AudioNodeInstance = InstanceType<typeof AudioNode>
export const $createAudioNode = (dataset: AudioNodeDataset): AudioNodeInstance => {
  return new AudioNode(dataset)
}
