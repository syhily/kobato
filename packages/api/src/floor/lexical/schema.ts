import { normalizeLexicalDialect } from '@kobato/api/floor/lexical/dialect'
import { FULL_EDITOR_NODE_TYPES, ROOT_NODE_TYPE } from '@kobato/api/floor/lexical/node-whitelist'
import { isSafeUrl } from '@kobato/api/floor/lexical/sanitize-url'
import {
  nonEmptyVerbatimStringSchema,
  nullishVerbatimStringSchema,
  optionalVerbatimStringSchema,
  verbatimStringSchema,
} from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export type LexicalNodeJson = {
  type: string
  version: number
  children?: LexicalNodeJson[]
}

export const MAX_TREE_DEPTH = 24

export const ARTICLE_LIST_MAX_DEPTH = 6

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

const SAFE_URL_MESSAGE = 'url must not use javascript:, data:, or vbscript: protocol'

const nodeSchema: z.ZodType<LexicalNodeJson> = z.lazy(() => nodeUnion)

const elementFields = {
  children: z.array(nodeSchema),
  direction: DIRECTION,
  format: ELEMENT_FORMAT,
  indent: INDENT,
  textFormat: z.int().optional(),
  textStyle: optionalVerbatimStringSchema,
} as const

const linkFields = {
  url: z
    .string()
    .trim()
    .refine((value) => isSafeUrl(value), { error: SAFE_URL_MESSAGE }),
  target: nullishVerbatimStringSchema,
  rel: nullishVerbatimStringSchema,
  title: nullishVerbatimStringSchema,
  ...elementFields,
} as const

const nodeUnion: z.ZodType<LexicalNodeJson> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('paragraph'), version: NODE_VERSION, ...elementFields }),
  z.object({ type: z.literal('linebreak'), version: NODE_VERSION }),
  z.object({
    type: z.literal('extended-heading'),
    version: NODE_VERSION,
    tag: z.enum(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']),
    ...elementFields,
  }),
  z.object({ type: z.literal('extended-quote'), version: NODE_VERSION, ...elementFields }),
  z.object({
    type: z.literal('list'),
    version: NODE_VERSION,
    listType: z.enum(['bullet', 'number', 'check']),
    start: z.int(),
    tag: z.enum(['ul', 'ol']),
    ...elementFields,
  }),
  z.object({
    type: z.literal('listitem'),
    version: NODE_VERSION,
    checked: z.boolean().optional(),
    value: z.int(),
    ...elementFields,
  }),
  z.object({ type: z.literal('link'), version: NODE_VERSION, ...linkFields }),
  z.object({
    type: z.literal('autolink'),
    version: NODE_VERSION,
    isUnlinked: z.boolean().optional(),
    ...linkFields,
  }),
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
  z.object({
    type: z.literal('table'),
    version: NODE_VERSION,
    colWidths: z.array(z.number()).optional(),
    rowStriping: z.boolean().optional(),
    frozenColumnCount: z.int().min(0).optional(),
    frozenRowCount: z.int().min(0).optional(),
    ...elementFields,
  }),
  z.object({
    type: z.literal('tablerow'),
    version: NODE_VERSION,
    height: z.number().optional(),
    ...elementFields,
  }),
  z.object({
    type: z.literal('tablecell'),
    version: NODE_VERSION,
    headerState: z.int().min(0),
    colSpan: z.int().min(1).optional(),
    rowSpan: z.int().min(1).optional(),
    width: z.number().optional(),
    backgroundColor: nullishVerbatimStringSchema,
    verticalAlign: optionalVerbatimStringSchema,
    ...elementFields,
  }),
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

export function boundTreeDepth(value: unknown, ctx: z.RefinementCtx): unknown {
  const root = value !== null && typeof value === 'object' && 'root' in value ? value.root : undefined
  if (root === null || typeof root !== 'object') {
    return value
  }
  const stack: Array<{ node: unknown; depth: number }> = [{ node: root, depth: 0 }]
  while (stack.length > 0) {
    const frame = stack.pop()
    if (!frame) {
      continue
    }
    if (frame.depth > MAX_TREE_DEPTH) {
      ctx.addIssue({ code: 'custom', message: `tree nesting exceeds the maximum depth of ${MAX_TREE_DEPTH}` })
      return value
    }
    const node = frame.node
    if (node !== null && typeof node === 'object' && 'children' in node) {
      const children = node.children
      if (Array.isArray(children)) {
        for (const child of children) {
          stack.push({ node: child, depth: frame.depth + 1 })
        }
      }
    }
  }
  return value
}

export const lexicalEditorStateObjectSchema = z.object({
  root: z.object({
    type: z.literal(ROOT_NODE_TYPE),
    version: NODE_VERSION,
    children: z.array(nodeSchema),
    direction: DIRECTION,
    format: ELEMENT_FORMAT,
    indent: INDENT,
  }),
})

type LexicalEditorStateObject = z.output<typeof lexicalEditorStateObjectSchema>

export interface LexicalNodePolicy {
  allowedTypes: ReadonlySet<string>
  maxListDepth: number
}

export function checkLexicalNodePolicy(
  state: LexicalEditorStateObject,
  ctx: z.RefinementCtx,
  policy: LexicalNodePolicy,
): void {
  const stack: Array<{ node: LexicalNodeJson; listDepth: number; path: PropertyKey[] }> = state.root.children.map(
    (node, index) => ({ node, listDepth: 0, path: ['root', 'children', index] }),
  )
  while (stack.length > 0) {
    const frame = stack.pop()
    if (!frame) {
      continue
    }
    const { node, listDepth, path } = frame
    if (!policy.allowedTypes.has(node.type)) {
      ctx.addIssue({ code: 'custom', message: `node type "${node.type}" is not allowed in this state`, path })
      continue
    }
    let childListDepth = listDepth
    if (node.type === 'list') {
      if (listDepth >= policy.maxListDepth) {
        ctx.addIssue({
          code: 'custom',
          message: `list nesting exceeds the maximum depth of ${policy.maxListDepth}`,
          path,
        })
        continue
      }
      childListDepth = listDepth + 1
    }
    node.children?.forEach((child, index) => {
      stack.push({ node: child, listDepth: childListDepth, path: [...path, 'children', index] })
    })
  }
}

const ARTICLE_NODE_POLICY: LexicalNodePolicy = {
  allowedTypes: new Set(FULL_EDITOR_NODE_TYPES),
  maxListDepth: ARTICLE_LIST_MAX_DEPTH,
}

export const lexicalEditorStateSchema = z.preprocess(
  boundTreeDepth,
  z.preprocess(
    normalizeLexicalDialect,
    lexicalEditorStateObjectSchema.superRefine((state, ctx) => checkLexicalNodePolicy(state, ctx, ARTICLE_NODE_POLICY)),
  ),
)

export type LexicalEditorState = z.output<typeof lexicalEditorStateSchema>

export const EMPTY_LEXICAL_EDITOR_STATE: LexicalEditorState = {
  root: { type: 'root', version: 1, children: [], direction: 'ltr', format: '', indent: 0 },
}
