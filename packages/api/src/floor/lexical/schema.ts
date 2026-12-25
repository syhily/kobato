import type { LexicalNodeJson } from '@kobato/api/floor/lexical/node-catalog'

import { normalizeLexicalDialect } from '@kobato/api/floor/lexical/dialect'
import { FULL_EDITOR_NODE_TYPES, nodeChildrenSchema } from '@kobato/api/floor/lexical/node-catalog'
import { ROOT_NODE_TYPE } from '@kobato/api/floor/lexical/node-whitelist'
import z from 'zod'

export const MAX_TREE_DEPTH = 24

export const ARTICLE_LIST_MAX_DEPTH = 6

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
      ctx.addIssue({ code: 'custom', message: 'validation.body.treeTooDeep', params: { max: MAX_TREE_DEPTH } })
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
    version: z.int().min(1),
    children: nodeChildrenSchema,
    direction: z.enum(['ltr', 'rtl']).nullable(),
    format: z.enum(['left', 'start', 'center', 'right', 'end', 'justify', '']),
    indent: z.int().min(0),
  }),
})

export type LexicalEditorStateObject = z.output<typeof lexicalEditorStateObjectSchema>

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
      ctx.addIssue({
        code: 'custom',
        message: 'validation.body.nodeNotAllowed',
        params: { type: node.type },
        path,
      })
      continue
    }
    let childListDepth = listDepth
    if (node.type === 'list') {
      if (listDepth >= policy.maxListDepth) {
        ctx.addIssue({
          code: 'custom',
          message: 'validation.body.listTooDeep',
          params: { max: policy.maxListDepth },
          path,
        })
        continue
      }
      childListDepth = listDepth + 1
    }
    if ('children' in node) {
      node.children.forEach((child, index) => {
        stack.push({ node: child, listDepth: childListDepth, path: [...path, 'children', index] })
      })
    }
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
