import type { VideoNodeDataset } from '@kobato/inkling/nodes/cards/card-commands'

import { assembleCardNodeOnce } from '@kobato/inkling/nodes/assemble-card-node'
import { videoDeclaration } from '@kobato/inkling/nodes/cards/video.declaration'
export { $isVideoNode } from '@kobato/inkling/nodes/base/nodes/video/VideoNode'
export type { SerializedVideoNode } from '@kobato/inkling/nodes/base/nodes/video/VideoNode'
export { INSERT_VIDEO_COMMAND } from '@kobato/inkling/nodes/cards/card-commands'
export type { VideoNodeDataset } from '@kobato/inkling/nodes/cards/card-commands'

export const VideoNode = assembleCardNodeOnce(videoDeclaration)
export type VideoNodeInstance = InstanceType<typeof VideoNode>
export const $createVideoNode = (dataset: VideoNodeDataset): VideoNodeInstance => {
  return new VideoNode(dataset)
}
