import { isSafeUrl } from '@kobato/api/floor/lexical/sanitize-url'
import {
  nonEmptyVerbatimStringSchema,
  nullishVerbatimStringSchema,
  optionalVerbatimStringSchema,
  verbatimStringSchema,
} from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

const NODE_VERSION = z.int().min(1)
const DIRECTION = z.enum(['ltr', 'rtl']).nullable()
const ELEMENT_FORMAT = z.enum(['left', 'start', 'center', 'right', 'end', 'justify', ''])
const INDENT = z.int().min(0)

const TEXT_FIELDS = {
  detail: z.int(),
  format: z.int(),
  mode: z.enum(['normal', 'token', 'segmented']),
  style: verbatimStringSchema,
  text: verbatimStringSchema,
} as const

const ELEMENT_BASE = {
  direction: DIRECTION,
  format: ELEMENT_FORMAT,
  indent: INDENT,
} as const

const linkFields = {
  url: z
    .string()
    .trim()
    .refine((value) => isSafeUrl(value), { error: 'validation.body.unsafeProtocol' }),
  target: nullishVerbatimStringSchema,
  rel: nullishVerbatimStringSchema,
  title: nullishVerbatimStringSchema,
  ...ELEMENT_BASE,
} as const

const paragraphLeaf = z.object({
  type: z.literal('paragraph'),
  version: NODE_VERSION,
  ...ELEMENT_BASE,
  textFormat: z.int().optional(),
  textStyle: optionalVerbatimStringSchema,
})
const extendedHeadingLeaf = z.object({
  type: z.literal('extended-heading'),
  version: NODE_VERSION,
  tag: z.enum(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']),
  ...ELEMENT_BASE,
})
const extendedQuoteLeaf = z.object({
  type: z.literal('extended-quote'),
  version: NODE_VERSION,
  ...ELEMENT_BASE,
})
const listLeaf = z.object({
  type: z.literal('list'),
  version: NODE_VERSION,
  listType: z.enum(['bullet', 'number', 'check']),
  start: z.int(),
  tag: z.enum(['ul', 'ol']).optional(),
  ...ELEMENT_BASE,
})
const listitemLeaf = z.object({
  type: z.literal('listitem'),
  version: NODE_VERSION,
  checked: z.boolean().optional(),
  value: z.int(),
  ...ELEMENT_BASE,
})
const linkLeaf = z.object({ type: z.literal('link'), version: NODE_VERSION, ...linkFields })
const autolinkLeaf = z.object({
  type: z.literal('autolink'),
  version: NODE_VERSION,
  isUnlinked: z.boolean().optional(),
  ...linkFields,
})
const tableLeaf = z.object({
  type: z.literal('table'),
  version: NODE_VERSION,
  colWidths: z.array(z.number()).optional(),
  rowStriping: z.boolean().optional(),
  frozenColumnCount: z.int().min(0).optional(),
  frozenRowCount: z.int().min(0).optional(),
  ...ELEMENT_BASE,
})
const tablerowLeaf = z.object({
  type: z.literal('tablerow'),
  version: NODE_VERSION,
  height: z.number().optional(),
  ...ELEMENT_BASE,
})
const tablecellLeaf = z.object({
  type: z.literal('tablecell'),
  version: NODE_VERSION,
  headerState: z.int().min(0),
  colSpan: z.int().min(1).optional(),
  rowSpan: z.int().min(1).optional(),
  width: z.number().optional(),
  backgroundColor: nullishVerbatimStringSchema,
  verticalAlign: optionalVerbatimStringSchema,
  ...ELEMENT_BASE,
})

const CONTAINER_LEAF_UNION = z.discriminatedUnion('type', [
  paragraphLeaf,
  extendedHeadingLeaf,
  extendedQuoteLeaf,
  listLeaf,
  listitemLeaf,
  linkLeaf,
  autolinkLeaf,
  tableLeaf,
  tablerowLeaf,
  tablecellLeaf,
])

const NON_CONTAINER_NODE_UNION = z.discriminatedUnion('type', [
  z.object({ type: z.literal('linebreak'), version: NODE_VERSION }),
  z.object({ type: z.literal('extended-text'), version: NODE_VERSION, ...TEXT_FIELDS }),
  z.object({
    type: z.literal('footnote-ref'),
    version: NODE_VERSION,
    ...TEXT_FIELDS,
    targetKey: nonEmptyVerbatimStringSchema,
  }),
  z.object({
    type: z.literal('image'),
    version: NODE_VERSION,
    src: verbatimStringSchema,
    caption: verbatimStringSchema,
    title: verbatimStringSchema,
    alt: verbatimStringSchema,
    cardWidth: z.enum(['regular', 'wide', 'full']),
    width: z.int().positive().nullable(),
    height: z.int().positive().nullable(),
    href: verbatimStringSchema,
    thumbhash: optionalVerbatimStringSchema,
    storagePath: optionalVerbatimStringSchema,
    imageId: optionalVerbatimStringSchema,
    layout: z.enum(['left', 'center', 'right']).optional(),
  }),
  z.object({
    type: z.literal('codeblock'),
    version: NODE_VERSION,
    code: verbatimStringSchema,
    language: verbatimStringSchema,
    caption: verbatimStringSchema,
    highlightedHtml: verbatimStringSchema,
  }),
  z.object({
    type: z.literal('math'),
    version: NODE_VERSION,
    tex: verbatimStringSchema,
    mathml: verbatimStringSchema,
    svg: verbatimStringSchema,
  }),
  z.object({
    type: z.literal('math-inline'),
    version: NODE_VERSION,
    tex: verbatimStringSchema,
    mathml: verbatimStringSchema,
    svg: verbatimStringSchema,
  }),
  z.object({
    type: z.literal('footnotedefinition'),
    version: NODE_VERSION,
    content: verbatimStringSchema,
    targetKey: nonEmptyVerbatimStringSchema,
    index: z.int().min(1),
  }),
  z.object({ type: z.literal('horizontalrule'), version: NODE_VERSION }),
  z.object({ type: z.literal('solution'), version: NODE_VERSION, content: verbatimStringSchema }),
  z.object({
    type: z.literal('two-column'),
    version: NODE_VERSION,
    left: verbatimStringSchema,
    right: verbatimStringSchema,
  }),
  z.object({
    type: z.literal('music-player'),
    version: NODE_VERSION,
    playerId: verbatimStringSchema,
    name: optionalVerbatimStringSchema,
    artist: optionalVerbatimStringSchema,
    cover: optionalVerbatimStringSchema,
    audioUrl: optionalVerbatimStringSchema,
    lyric: optionalVerbatimStringSchema,
  }),
])

type ContainerFields = z.output<typeof CONTAINER_LEAF_UNION>
type NonContainerJson = z.output<typeof NON_CONTAINER_NODE_UNION>

type WithChildren<T> = T extends unknown ? T & { children: LexicalNodeJson[] } : never

export type LexicalNodeJson = NonContainerJson | WithChildren<ContainerFields>

export const nodeChildrenSchema: z.ZodType<LexicalNodeJson[]> = z.lazy(() => z.array(nodeUnion))

const paragraphNode = paragraphLeaf.extend({ children: nodeChildrenSchema })
const extendedHeadingNode = extendedHeadingLeaf.extend({ children: nodeChildrenSchema })
const extendedQuoteNode = extendedQuoteLeaf.extend({ children: nodeChildrenSchema })
const listNode = listLeaf.extend({ children: nodeChildrenSchema })
const listitemNode = listitemLeaf.extend({ children: nodeChildrenSchema })
const linkNode = linkLeaf.extend({ children: nodeChildrenSchema })
const autolinkNode = autolinkLeaf.extend({ children: nodeChildrenSchema })
const tableNode = tableLeaf.extend({ children: nodeChildrenSchema })
const tablerowNode = tablerowLeaf.extend({ children: nodeChildrenSchema })
const tablecellNode = tablecellLeaf.extend({ children: nodeChildrenSchema })

export const nodeUnion = z.discriminatedUnion('type', [
  paragraphNode,
  extendedHeadingNode,
  extendedQuoteNode,
  listNode,
  listitemNode,
  linkNode,
  autolinkNode,
  tableNode,
  tablerowNode,
  tablecellNode,
  ...NON_CONTAINER_NODE_UNION.options,
])

export type LexicalNodeType = LexicalNodeJson['type']

const NON_COMMENT_TYPES = [
  'extended-heading',
  'image',
  'footnote-ref',
  'footnotedefinition',
  'horizontalrule',
  'table',
  'tablerow',
  'tablecell',
  'solution',
  'two-column',
  'music-player',
] as const satisfies readonly LexicalNodeType[]

export type FullEditorNodeType = LexicalNodeType
export type CommentNodeType = Exclude<LexicalNodeType, (typeof NON_COMMENT_TYPES)[number]>

export const FULL_EDITOR_NODE_TYPES: readonly FullEditorNodeType[] = nodeUnion.options.map(
  (schema) => schema.shape.type.value,
)
export const COMMENT_NODE_TYPES: readonly CommentNodeType[] = FULL_EDITOR_NODE_TYPES.filter(
  (type): type is CommentNodeType => !NON_COMMENT_TYPES.some((excluded) => excluded === type),
)
