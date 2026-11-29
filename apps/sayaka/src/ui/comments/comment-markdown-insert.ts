export const MARKDOWN_ACTIONS = [
  'bold',
  'italic',
  'strikethrough',
  'inlineCode',
  'link',
  'quote',
  'unorderedList',
  'orderedList',
  'codeBlock',
] as const

export type MarkdownAction = (typeof MARKDOWN_ACTIONS)[number]

export interface MarkdownTextModel {
  value: string
  selectionStart: number
  selectionEnd: number
}

const WRAP_MARKERS: Partial<Record<MarkdownAction, { before: string; after: string }>> = {
  bold: { before: '**', after: '**' },
  italic: { before: '*', after: '*' },
  strikethrough: { before: '~~', after: '~~' },
  inlineCode: { before: '`', after: '`' },
}

function applyWrap(model: MarkdownTextModel, before: string, after: string): MarkdownTextModel {
  const { value, selectionStart, selectionEnd } = model
  const selected = value.slice(selectionStart, selectionEnd)
  const next = value.slice(0, selectionStart) + before + selected + after + value.slice(selectionEnd)
  const caretOffset = selected.length === 0 ? 0 : before.length
  const start = selectionStart + caretOffset
  return { value: next, selectionStart: start, selectionEnd: start + selected.length }
}

function applyLink(model: MarkdownTextModel): MarkdownTextModel {
  const { value, selectionStart, selectionEnd } = model
  const selected = value.slice(selectionStart, selectionEnd)
  const inserted = `[${selected}](url)`
  const next = value.slice(0, selectionStart) + inserted + value.slice(selectionEnd)
  if (selected.length === 0) {
    const caret = selectionStart + 1
    return { value: next, selectionStart: caret, selectionEnd: caret }
  }
  const start = selectionStart + 1
  return { value: next, selectionStart: start, selectionEnd: start + selected.length }
}

function applyLinePrefix(model: MarkdownTextModel, prefix: (index: number) => string): MarkdownTextModel {
  const { value, selectionStart, selectionEnd } = model
  const startLine = value.lastIndexOf('\n', selectionStart - 1) + 1
  const endBreak = value.indexOf('\n', selectionEnd)
  const endLine = endBreak === -1 ? value.length : endBreak
  const block = value.slice(startLine, endLine)
  const lines = block.split('\n')
  const prefixed = lines.map((line, index) => `${prefix(index)}${line}`).join('\n')
  const next = value.slice(0, startLine) + prefixed + value.slice(endLine)
  const start = startLine
  return { value: next, selectionStart: start, selectionEnd: start + prefixed.length }
}

function applyCodeBlock(model: MarkdownTextModel): MarkdownTextModel {
  const { value, selectionStart, selectionEnd } = model
  const selected = value.slice(selectionStart, selectionEnd)
  const inserted = '```\n' + selected + '\n```'
  const next = value.slice(0, selectionStart) + inserted + value.slice(selectionEnd)
  if (selected.length === 0) {
    const caret = selectionStart + '```\n'.length
    return { value: next, selectionStart: caret, selectionEnd: caret }
  }
  const start = selectionStart + '```\n'.length
  return { value: next, selectionStart: start, selectionEnd: start + selected.length }
}

export function applyMarkdownAction(model: MarkdownTextModel, action: MarkdownAction): MarkdownTextModel {
  const wrap = WRAP_MARKERS[action]
  if (wrap !== undefined) {
    return applyWrap(model, wrap.before, wrap.after)
  }
  if (action === 'link') {
    return applyLink(model)
  }
  if (action === 'quote') {
    return applyLinePrefix(model, () => '> ')
  }
  if (action === 'unorderedList') {
    return applyLinePrefix(model, () => '- ')
  }
  if (action === 'orderedList') {
    return applyLinePrefix(model, (index) => `${index + 1}. `)
  }
  return applyCodeBlock(model)
}
