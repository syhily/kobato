import type { VideoNodeDataset } from './cards/card-commands'

import { assembleCardNodeOnce } from './assemble-card-node'
import { videoDeclaration } from './cards/video.declaration'
export { $isVideoNode } from './base/nodes/video/VideoNode'
export type { SerializedVideoNode } from './base/nodes/video/VideoNode'
export { INSERT_VIDEO_COMMAND } from './cards/card-commands'
export type { VideoNodeDataset } from './cards/card-commands'

export const VideoNode = assembleCardNodeOnce(videoDeclaration)
export type VideoNodeInstance = InstanceType<typeof VideoNode>
export const $createVideoNode = (dataset: VideoNodeDataset): VideoNodeInstance => {
  return new VideoNode(dataset)
}
