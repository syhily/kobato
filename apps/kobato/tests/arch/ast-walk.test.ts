import {
  applyAllowlist,
  callArgumentsOf,
  exactTextOf,
  identifierNameOf,
  isAstNode,
  lineStartsOf,
  literalTextOf,
  parseAst,
  positionAt,
  pushViolation,
  scanSources,
  templateTextOf,
  walkAst,
  type AstNode,
  type ScanViolation,
  type ViolationContext,
} from '@tests/arch/ast-walk'
import { describe, expect, it } from 'vitest'

function firstNodeOfType(source: string, type: string, file = 'fixture.ts'): AstNode {
  const found: AstNode[] = []
  walkAst(
    parseAst(file, source),
    { found },
    {
      enter: (node, ctx) => {
        if (node.type === type) {
          ctx.found.push(node)
        }
      },
    },
  )
  return found[0]
}

describe('walkAst', () => {
  it('enters nodes depth-first in source order and skips the type, start, end and loc keys', () => {
    const leaf = (type: string, start: number): AstNode => ({ type, start, end: start + 1 })
    const root: AstNode = {
      type: 'root',
      start: 0,
      end: 9,
      loc: { type: 'source-location', start: 0, end: 9 },
      child: leaf('first', 1),
      list: [leaf('second', 3), 'text', 7, leaf('third', 5)],
      wrapper: { nested: leaf('buried', 7) },
    }

    const entered: string[] = []
    walkAst(
      root,
      { entered },
      {
        enter: (node, ctx) => {
          ctx.entered.push(node.type)
        },
      },
    )

    expect(isAstNode(root)).toBe(true)
    expect(isAstNode({ type: 'bare', start: 0, end: 0 })).toBe(true)
    expect(isAstNode(null)).toBe(false)
    expect(isAstNode('root')).toBe(false)
    expect(isAstNode({ start: 0, end: 0 })).toBe(false)
    expect(isAstNode({ type: 7, start: 0, end: 0 })).toBe(false)

    expect(entered).toEqual(['root', 'first', 'second', 'third'])
  })

  it('applies the child context to the subtree only, not to the entered node itself', () => {
    interface WalkContext {
      flagged: string[]
      insideTemplate: boolean
    }
    const context: WalkContext = { flagged: [], insideTemplate: false }
    walkAst(parseAst('fixture.ts', 'export const tagged = `a${region}`\nexport const plain = "z"'), context, {
      enter: (node, ctx) => {
        if (ctx.insideTemplate) {
          ctx.flagged.push(node.type)
        }
      },
      childContext: (node, ctx) => (node.type === 'TemplateLiteral' ? { ...ctx, insideTemplate: true } : ctx),
    })

    expect(context.flagged).toEqual(['TemplateElement', 'TemplateElement', 'Identifier'])
  })

  it('shares one context object through every level when no child context is given', () => {
    const program = parseAst('fixture.ts', 'outer(inner(deepest))')
    const context = { calls: 0 }
    const contexts = new Set<{ calls: number }>()
    walkAst(program, context, {
      enter: (node, ctx) => {
        contexts.add(ctx)
        ctx.calls += 1
      },
    })

    expect(context.calls).toBeGreaterThan(0)
    expect(contexts.size).toBe(1)
  })
})

describe('parseAst', () => {
  it('parses ts and tsx sources by extension', () => {
    expect(parseAst('fixture.ts', 'export const value = 1').type).toBe('Program')

    const program = parseAst('fixture.tsx', 'export const el = <img alt="cover" />')
    const types: string[] = []
    walkAst(
      program,
      { types },
      {
        enter: (node, ctx) => {
          ctx.types.push(node.type)
        },
      },
    )
    expect(types).toContain('JSXAttribute')
    expect(types).toContain('JSXIdentifier')
  })

  it('throws a file-naming error when a source cannot be parsed', () => {
    expect(() => parseAst('fixture.ts', 'this is not valid TypeScript {{{')).toThrow('failed to parse fixture.ts')
  })
})

describe('literal readers', () => {
  it('reads identifier names from Identifier and JSXIdentifier nodes only', () => {
    const attribute = firstNodeOfType('export const el = <img alt="cover" />', 'JSXAttribute', 'fixture.tsx')
    expect(identifierNameOf(attribute.name)).toBe('alt')
    expect(identifierNameOf(attribute)).toBeNull()
    expect(identifierNameOf(firstNodeOfType('const total = sum(parts)', 'Identifier'))).toBe('total')
    expect(identifierNameOf('total')).toBeNull()
  })

  it('joins template quasis with the interpolation marker and reports interpolation', () => {
    const interpolated = firstNodeOfType('const tag = `en-${region}`', 'TemplateLiteral')
    expect(templateTextOf(interpolated)).toEqual({ text: 'en-…', interpolated: true })
    const exact = firstNodeOfType('const tag = `en-US`', 'TemplateLiteral')
    expect(templateTextOf(exact)).toEqual({ text: 'en-US', interpolated: false })
    expect(templateTextOf(firstNodeOfType('const tag = "en-US"', 'Literal'))).toBeNull()
  })

  it('reads string literals, templates and JSX expression containers', () => {
    expect(literalTextOf(firstNodeOfType('const tag = "en-US"', 'Literal'))).toBe('en-US')
    expect(literalTextOf(firstNodeOfType('const tag = `en-${region}`', 'TemplateLiteral'))).toBe('en-…')
    const container = firstNodeOfType('export const el = <p>{"hi"}</p>', 'JSXExpressionContainer', 'fixture.tsx')
    expect(literalTextOf(container)).toBe('hi')
    expect(literalTextOf(container.expression)).toBe('hi')
    expect(literalTextOf(firstNodeOfType('const count = 7', 'Literal'))).toBeNull()
    expect(literalTextOf('tag')).toBeNull()
  })

  it('reads exact text only from literals and interpolation-free templates', () => {
    expect(exactTextOf(firstNodeOfType('const tag = "en-US"', 'Literal'))).toBe('en-US')
    expect(exactTextOf(firstNodeOfType('const tag = `en-US`', 'TemplateLiteral'))).toBe('en-US')
    expect(exactTextOf(firstNodeOfType('const tag = `en-${region}`', 'TemplateLiteral'))).toBeNull()
    expect(exactTextOf(firstNodeOfType('const count = 7', 'Literal'))).toBeNull()
    expect(exactTextOf({ type: 'Identifier', name: 'tag', start: 0, end: 3 })).toBeNull()
  })
})

describe('positionAt', () => {
  it('reports a 1-based line and column from a source offset', () => {
    const source = 'a\nbc\nd'
    expect(positionAt(lineStartsOf(source), 0)).toEqual({ line: 1, column: 1 })
    expect(positionAt(lineStartsOf(source), 3)).toEqual({ line: 2, column: 2 })
    expect(positionAt(lineStartsOf(source), 5)).toEqual({ line: 3, column: 1 })
  })
})

describe('violation helpers', () => {
  it('counts call arguments and pushes a positioned violation into the shared context', () => {
    const source = 'const ignored = 1\ntoast.error(message)'
    const call = firstNodeOfType(source, 'CallExpression')
    expect(callArgumentsOf(call)).toHaveLength(1)
    expect(callArgumentsOf(firstNodeOfType(source, 'VariableDeclaration'))).toEqual([])

    const context: ViolationContext = { file: 'fixture.ts', lineStarts: lineStartsOf(source), violations: [] }
    pushViolation(context, 'fixture-rule', call, 'text')
    expect(context.violations).toEqual([{ rule: 'fixture-rule', file: 'fixture.ts', line: 2, column: 1, text: 'text' }])
  })
})

describe('applyAllowlist', () => {
  const violations: ScanViolation[] = [
    { rule: 'kept-rule', file: 'pkg/area/first.ts', line: 1, column: 1, text: ' snippet ' },
    { rule: 'other-rule', file: 'pkg/area/first.ts', line: 2, column: 1, text: 'snippet' },
    { rule: 'kept-rule', file: 'pkg/area/nested/second.ts', line: 3, column: 1, text: 'snippet' },
    { rule: 'kept-rule', file: 'pkg/elsewhere/third.ts', line: 4, column: 1, text: 'snippet' },
  ]

  it('exempts by path prefix, named rules and trimmed text, and reports both outcomes', () => {
    const result = applyAllowlist(violations, [{ path: 'pkg/area', rules: ['kept-rule'], text: 'snippet' }])

    expect(result.allowlisted.map((violation) => violation.file)).toEqual([
      'pkg/area/first.ts',
      'pkg/area/nested/second.ts',
    ])
    expect(result.violations.map((violation) => violation.file)).toEqual([
      'pkg/area/first.ts',
      'pkg/elsewhere/third.ts',
    ])
    expect(result.violations.map((violation) => violation.rule)).toEqual(['other-rule', 'kept-rule'])
  })

  it('matches every rule and any text when an entry narrows neither', () => {
    const result = applyAllowlist(violations, [{ path: 'pkg/area/first.ts' }])

    expect(result.allowlisted.map((violation) => violation.rule)).toEqual(['kept-rule', 'other-rule'])
    expect(result.violations.map((violation) => violation.file)).toEqual([
      'pkg/area/nested/second.ts',
      'pkg/elsewhere/third.ts',
    ])
  })

  it('exempts nothing when the path, the rule or the text misses', () => {
    expect(applyAllowlist(violations, [{ path: 'pkg/area', rules: ['missing-rule'] }]).allowlisted).toEqual([])
    expect(applyAllowlist(violations, [{ path: 'pkg/area', text: 'unrelated' }]).allowlisted).toEqual([])
    expect(applyAllowlist(violations, [{ path: 'pkg/other' }]).allowlisted).toEqual([])
  })
})

describe('scanSources', () => {
  const FIRST = 'apps/kobato/tests/arch/repo-comments.ts'
  const SECOND = 'apps/kobato/tests/arch/repo-files.ts'
  const scanFile = (source: string, file: string): ScanViolation[] => [
    { rule: 'fixture-rule', file, line: 1, column: 1, text: file },
  ]

  it('discovers, deduplicates, sorts and scans the roots', () => {
    const result = scanSources({ roots: [SECOND, FIRST, FIRST] }, scanFile)

    expect(result.scannedFiles).toEqual([FIRST, SECOND])
    expect(result.skippedFiles).toEqual([])
    expect(result.violations).toEqual([
      { rule: 'fixture-rule', file: FIRST, line: 1, column: 1, text: FIRST },
      { rule: 'fixture-rule', file: SECOND, line: 1, column: 1, text: SECOND },
    ])
    expect(result.allowlisted).toEqual([])
  })

  it('reports a skipped file without scanning it', () => {
    const result = scanSources({ roots: [FIRST, SECOND], skip: (file) => file === SECOND }, scanFile)

    expect(result.skippedFiles).toEqual([SECOND])
    expect(result.scannedFiles).toEqual([FIRST])
    expect(result.violations).toEqual([{ rule: 'fixture-rule', file: FIRST, line: 1, column: 1, text: FIRST }])
    expect(result.allowlisted).toEqual([])
  })

  it('applies the allowlist to the collected violations', () => {
    const result = scanSources(
      {
        roots: [FIRST, SECOND],
        allowlist: [{ path: 'apps/kobato/tests/arch/repo-files.ts', rules: ['fixture-rule'] }],
      },
      scanFile,
    )

    expect(result.allowlisted.map((violation) => violation.file)).toEqual([SECOND])
    expect(result.violations.map((violation) => violation.file)).toEqual([FIRST])
  })
})
