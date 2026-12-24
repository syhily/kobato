import { LinkNode } from '@lexical/link'

import { EXTENDED_TEXT_NODE_PAIR } from './base/nodes/extended-node-pairs'
import { TKNode } from './base/nodes/TKNode'

const MINIMAL_NODES = [...EXTENDED_TEXT_NODE_PAIR, LinkNode, TKNode]

export default MINIMAL_NODES
