import { describe, expect, it } from 'vitest'

// @vitest-environment happy-dom
import { applyMarkdownAction, MARKDOWN_ACTIONS } from '@/ui/design/lib/comment-markdown-insert'

function model(value: string, selectionStart: number, selectionEnd = selectionStart) {
  return { value, selectionStart, selectionEnd }
}

describe('comment-markdown-insert', () => {
  it('exposes the toolbar action list', () => {
    expect(MARKDOWN_ACTIONS).toEqual([
      'bold',
      'italic',
      'strikethrough',
      'inlineCode',
      'link',
      'quote',
      'unorderedList',
      'orderedList',
      'codeBlock',
    ])
  })

  it('wraps a selection with the bold markers and keeps the selection inside', () => {
    const next = applyMarkdownAction(model('hello world', 0, 5), 'bold')
    expect(next).toEqual({ value: '**hello** world', selectionStart: 2, selectionEnd: 7 })
  })

  it('wraps an empty caret with markers and places the caret between them', () => {
    const next = applyMarkdownAction(model('text', 2), 'italic')
    expect(next).toEqual({ value: 'te**xt', selectionStart: 2, selectionEnd: 2 })
  })

  it('wraps with the strikethrough markers', () => {
    const next = applyMarkdownAction(model('gone', 0, 4), 'strikethrough')
    expect(next).toEqual({ value: '~~gone~~', selectionStart: 2, selectionEnd: 6 })
  })

  it('wraps with inline-code backticks', () => {
    const next = applyMarkdownAction(model('const x', 0, 5), 'inlineCode')
    expect(next).toEqual({ value: '`const` x', selectionStart: 1, selectionEnd: 6 })
  })

  it('turns a selection into a link keeping the text selected', () => {
    const next = applyMarkdownAction(model('see docs', 4, 8), 'link')
    expect(next).toEqual({ value: 'see [docs](url)', selectionStart: 5, selectionEnd: 9 })
  })

  it('inserts an empty link with the caret inside the brackets', () => {
    const next = applyMarkdownAction(model('text', 4), 'link')
    expect(next).toEqual({ value: 'text[](url)', selectionStart: 5, selectionEnd: 5 })
  })

  it('quotes every selected line', () => {
    const next = applyMarkdownAction(model('one\ntwo', 0, 7), 'quote')
    expect(next).toEqual({ value: '> one\n> two', selectionStart: 0, selectionEnd: 11 })
  })

  it('quotes the line the caret sits on', () => {
    const next = applyMarkdownAction(model('one\ntwo', 4), 'quote')
    expect(next).toEqual({ value: 'one\n> two', selectionStart: 4, selectionEnd: 9 })
  })

  it('lists every selected line with an unordered marker', () => {
    const next = applyMarkdownAction(model('one\ntwo', 0, 7), 'unorderedList')
    expect(next).toEqual({ value: '- one\n- two', selectionStart: 0, selectionEnd: 11 })
  })

  it('numbers every selected line', () => {
    const next = applyMarkdownAction(model('one\ntwo\nthree', 0, 13), 'orderedList')
    expect(next).toEqual({ value: '1. one\n2. two\n3. three', selectionStart: 0, selectionEnd: 22 })
  })

  it('fences a selection and keeps it selected inside the fence', () => {
    const next = applyMarkdownAction(model('code here', 0, 4), 'codeBlock')
    expect(next).toEqual({ value: '```\ncode\n``` here', selectionStart: 4, selectionEnd: 8 })
  })

  it('fences an empty caret and places it on the inner line', () => {
    const next = applyMarkdownAction(model('text', 4), 'codeBlock')
    expect(next).toEqual({ value: 'text```\n\n```', selectionStart: 8, selectionEnd: 8 })
  })
})
