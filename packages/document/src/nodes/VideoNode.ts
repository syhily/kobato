import type { VideoNodeDataset } from '@kobato/document/nodes/cards/card-commands'

import { assembleCardNodeOnce } from '@kobato/document/nodes/assemble-card-node'
import { videoDeclaration } from '@kobato/document/nodes/cards/video.declaration'
export { $isVideoNode } from '@kobato/document/nodes/base/nodes/video/VideoNode'
export type { SerializedVideoNode } from '@kobato/document/nodes/base/nodes/video/VideoNode'
export { INSERT_VIDEO_COMMAND } from '@kobato/document/nodes/cards/card-commands'
export type { VideoNodeDataset } from '@kobato/document/nodes/cards/card-commands'

export const VideoNode = assembleCardNodeOnce(videoDeclaration)
export type VideoNodeInstance = InstanceType<typeof VideoNode>
export const $createVideoNode = (dataset: VideoNodeDataset): VideoNodeInstance => {
  return new VideoNode(dataset)
}
