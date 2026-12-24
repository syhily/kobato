import type { AudioNodeDataset } from './cards/card-commands'

import { assembleCardNodeOnce } from './assemble-card-node'
import { audioDeclaration } from './cards/audio.declaration'
export { $isAudioNode } from './base/nodes/audio/AudioNode'
export type { SerializedAudioNode } from './base/nodes/audio/AudioNode'
export { INSERT_AUDIO_COMMAND } from './cards/card-commands'
export type { AudioNodeDataset } from './cards/card-commands'

export const AudioNode = assembleCardNodeOnce(audioDeclaration)
export type AudioNodeInstance = InstanceType<typeof AudioNode>
export const $createAudioNode = (dataset: AudioNodeDataset): AudioNodeInstance => {
  return new AudioNode(dataset)
}
