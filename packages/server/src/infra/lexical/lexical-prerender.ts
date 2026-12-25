import type { LexicalNodeJson } from '@kobato/api/floor/lexical/node-catalog'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'

import { visitLexicalNodes } from '@kobato/api/floor/lexical/walk'
import { KATEX_OPTIONS } from '@kobato/server/infra/lexical/katex'
import {
  SHIKI_SUPPORTED_LANGUAGES,
  SHIKI_THEMES,
  createShikiHighlighter,
  shikiTransformers,
} from '@kobato/server/infra/lexical/shiki'
import { getLogger } from '@kobato/server/infra/logger'
import { createPromiseMemo } from '@kobato/server/infra/memo'
import katex from 'katex'

const log = getLogger('lexical.prerender')

type MathNodeView = Extract<LexicalNodeJson, { type: 'math' | 'math-inline' }>
type CodeblockNodeView = Extract<LexicalNodeJson, { type: 'codeblock' }>

export interface LexicalPrerenderPorts {
  renderMath?: (tex: string, options: { displayMode: boolean }) => string
  loadHighlighter?: () => Promise<Awaited<ReturnType<typeof createShikiHighlighter>>>
  supportedLanguages?: ReadonlySet<string>
}

export async function prerenderLexicalEditorState(
  state: LexicalEditorState,
  ports: LexicalPrerenderPorts = {},
): Promise<LexicalEditorState> {
  const mathBlocks: MathNodeView[] = []
  const mathInlines: MathNodeView[] = []
  const codeblocks: CodeblockNodeView[] = []

  visitLexicalNodes(state, (node) => {
    if (node.type === 'math' || node.type === 'math-inline') {
      const view = node
      if (view.tex !== '' && view.mathml === '') {
        if (node.type === 'math') {
          mathBlocks.push(view)
        } else {
          mathInlines.push(view)
        }
      }
      return
    }
    if (node.type === 'codeblock') {
      const view = node
      if (view.code !== '' && view.highlightedHtml === '') {
        codeblocks.push(view)
      }
    }
  })

  if (mathBlocks.length === 0 && mathInlines.length === 0 && codeblocks.length === 0) {
    return state
  }

  runKatexPasses(mathBlocks, mathInlines, ports.renderMath)
  await runShikiPasses(codeblocks, ports.loadHighlighter, ports.supportedLanguages ?? SHIKI_SUPPORTED_LANGUAGES)

  return state
}

const getShikiHighlighter = createPromiseMemo(() => createShikiHighlighter())

async function runShikiPasses(
  blocks: CodeblockNodeView[],
  loadHighlighter: LexicalPrerenderPorts['loadHighlighter'],
  supportedLanguages: ReadonlySet<string>,
): Promise<void> {
  if (blocks.length === 0) {
    return
  }
  let highlighter: Awaited<ReturnType<typeof createShikiHighlighter>>
  try {
    highlighter = await (loadHighlighter ?? getShikiHighlighter)()
  } catch {
    return
  }
  await Promise.all(
    blocks.map(async (block) => {
      try {
        block.highlightedHtml = highlighter.codeToHtml(block.code, {
          lang: block.language !== '' && supportedLanguages.has(block.language) ? block.language : 'text',
          themes: SHIKI_THEMES,
          defaultColor: false,
          transformers: shikiTransformers(),
        })
      } catch (err) {
        log.warn('shiki pass failed for codeblock node', { error: String(err) })
      }
    }),
  )
}

function runKatexPasses(
  blocks: MathNodeView[],
  inlines: MathNodeView[],
  renderMath?: LexicalPrerenderPorts['renderMath'],
): void {
  if (blocks.length === 0 && inlines.length === 0) {
    return
  }
  for (const node of blocks) {
    try {
      node.mathml = renderMath
        ? renderMath(node.tex, { displayMode: true })
        : katex.renderToString(node.tex, { ...KATEX_OPTIONS, displayMode: true })
    } catch (err) {
      log.warn('katex block render failed', { error: String(err) })
    }
  }
  for (const node of inlines) {
    try {
      node.mathml = renderMath
        ? renderMath(node.tex, { displayMode: false })
        : katex.renderToString(node.tex, { ...KATEX_OPTIONS, displayMode: false })
    } catch (err) {
      log.warn('katex inline render failed', { error: String(err) })
    }
  }
}
