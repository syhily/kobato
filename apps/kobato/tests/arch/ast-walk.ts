import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { readRaw, walkFiles } from '@tests/arch/repo-files'
import { parseSync } from 'vite'

export interface AstNode {
  readonly type: string
  readonly start: number
  readonly end: number
  readonly [key: string]: unknown
}

export function isAstNode(value: unknown): value is AstNode {
  return value !== null && typeof value === 'object' && 'type' in value && typeof value.type === 'string'
}

export function parseAst(file: string, source: string): AstNode {
  const parsed = parseSync(file, source, { lang: file.endsWith('.tsx') ? 'tsx' : 'ts' })
  if (parsed.errors.length > 0) {
    throw new Error(`failed to parse ${file}`)
  }
  return testFixture<AstNode>(parsed.program)
}

export interface AstWalkRules<Ctx> {
  readonly enter: (node: AstNode, ctx: Ctx) => void
  readonly childContext?: (node: AstNode, ctx: Ctx) => Ctx
}

const WALK_SKIPPED_KEYS: ReadonlySet<string> = new Set(['type', 'start', 'end', 'loc'])

export function walkAst<Ctx>(node: AstNode, ctx: Ctx, rules: AstWalkRules<Ctx>): void {
  rules.enter(node, ctx)
  const childContext = rules.childContext
  const childCtx = childContext === undefined ? ctx : childContext(node, ctx)
  for (const [key, value] of Object.entries(node)) {
    if (WALK_SKIPPED_KEYS.has(key)) {
      continue
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (isAstNode(item)) {
          walkAst(item, childCtx, rules)
        }
      }
    } else if (isAstNode(value)) {
      walkAst(value, childCtx, rules)
    }
  }
}

export function identifierNameOf(node: unknown): string | null {
  if (!isAstNode(node)) {
    return null
  }
  if ((node.type === 'Identifier' || node.type === 'JSXIdentifier') && typeof node.name === 'string') {
    return node.name
  }
  return null
}

export function callArgumentsOf(node: AstNode): unknown[] {
  const args = node.arguments
  return Array.isArray(args) ? args : []
}

const INTERPOLATION_MARKER = '…'

function quasiText(quasi: unknown): string {
  if (!isAstNode(quasi)) {
    return ''
  }
  const value = quasi.value
  if (value === null || typeof value !== 'object') {
    return ''
  }
  const cooked = 'cooked' in value && typeof value.cooked === 'string' ? value.cooked : undefined
  const raw = 'raw' in value && typeof value.raw === 'string' ? value.raw : undefined
  return cooked ?? raw ?? ''
}

export function templateTextOf(node: AstNode): { readonly text: string; readonly interpolated: boolean } | null {
  const quasis = node.quasis
  if (!Array.isArray(quasis)) {
    return null
  }
  const parts: string[] = []
  for (const quasi of quasis) {
    parts.push(quasiText(quasi))
  }
  const expressions = node.expressions
  return {
    text: parts.join(INTERPOLATION_MARKER),
    interpolated: Array.isArray(expressions) && expressions.length > 0,
  }
}

export function literalTextOf(node: unknown): string | null {
  if (!isAstNode(node)) {
    return null
  }
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return node.value
  }
  if (node.type === 'TemplateLiteral') {
    return templateTextOf(node)?.text ?? null
  }
  if (node.type === 'JSXExpressionContainer') {
    return literalTextOf(node.expression)
  }
  return null
}

export function exactTextOf(node: unknown): string | null {
  if (!isAstNode(node)) {
    return null
  }
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return node.value
  }
  if (node.type === 'TemplateLiteral') {
    const template = templateTextOf(node)
    return template !== null && !template.interpolated ? template.text : null
  }
  return null
}

export function lineStartsOf(source: string): readonly number[] {
  const starts = [0]
  let newline = source.indexOf('\n')
  while (newline !== -1) {
    starts.push(newline + 1)
    newline = source.indexOf('\n', newline + 1)
  }
  return starts
}

export function positionAt(starts: readonly number[], offset: number): { line: number; column: number } {
  let low = 0
  let high = starts.length - 1
  while (low < high) {
    const mid = (low + high + 1) >> 1
    if (starts[mid] <= offset) {
      low = mid
    } else {
      high = mid - 1
    }
  }
  return { line: low + 1, column: offset - starts[low] + 1 }
}

export interface ScanViolation<Rule extends string = string> {
  readonly rule: Rule
  readonly file: string
  readonly line: number
  readonly column: number
  readonly text: string
}

export interface ScanAllowlistEntry<Rule extends string = string> {
  readonly path: string
  readonly rules?: readonly Rule[]
  readonly text?: string
}

export interface ViolationContext<Rule extends string = string> {
  readonly file: string
  readonly lineStarts: readonly number[]
  readonly violations: ScanViolation<Rule>[]
}

export function pushViolation<Rule extends string>(
  ctx: ViolationContext<Rule>,
  rule: Rule,
  node: AstNode,
  text: string,
): void {
  const { line, column } = positionAt(ctx.lineStarts, node.start)
  ctx.violations.push({ rule, file: ctx.file, line, column, text })
}

export function applyAllowlist<R extends string>(
  violations: readonly ScanViolation<R>[],
  allowlist: readonly ScanAllowlistEntry<R>[],
): { readonly violations: ScanViolation<R>[]; readonly allowlisted: ScanViolation<R>[] } {
  const kept: ScanViolation<R>[] = []
  const exempt: ScanViolation<R>[] = []
  for (const violation of violations) {
    const matched = allowlist.some(
      (entry) =>
        (violation.file === entry.path || violation.file.startsWith(`${entry.path}/`)) &&
        (entry.rules === undefined || entry.rules.includes(violation.rule)) &&
        (entry.text === undefined || violation.text.trim() === entry.text),
    )
    if (matched) {
      exempt.push(violation)
    } else {
      kept.push(violation)
    }
  }
  return { violations: kept, allowlisted: exempt }
}

export interface SourceScanOptions<R extends string = string> {
  readonly roots: readonly string[]
  readonly allowlist?: readonly ScanAllowlistEntry<R>[]
  readonly skip?: (file: string) => boolean
}

export interface SourceScanResult<R extends string = string> {
  readonly violations: ScanViolation<R>[]
  readonly allowlisted: ScanViolation<R>[]
  readonly scannedFiles: string[]
  readonly skippedFiles: string[]
}

const SCANNABLE_EXTENSIONS: readonly string[] = ['.ts', '.tsx']

const GENERATED_DECLARATION_SUFFIX = '.d.ts'

export function scanSources<R extends string>(
  options: SourceScanOptions<R>,
  scanFile: (source: string, file: string) => ScanViolation<R>[],
): SourceScanResult<R> {
  const discovered = [
    ...new Set(
      options.roots.flatMap((root) =>
        walkFiles(root, {
          extensions: SCANNABLE_EXTENSIONS,
          filter: (file) => !file.endsWith(GENERATED_DECLARATION_SUFFIX),
        }),
      ),
    ),
  ].sort()
  const skip = options.skip
  const skippedFiles = skip === undefined ? [] : discovered.filter((file) => skip(file))
  const skipped = new Set(skippedFiles)
  const scannedFiles = discovered.filter((file) => !skipped.has(file))
  const violations: ScanViolation<R>[] = []
  for (const file of scannedFiles) {
    violations.push(...scanFile(readRaw(file), file))
  }
  const filtered = applyAllowlist(violations, options.allowlist ?? [])
  return { violations: filtered.violations, allowlisted: filtered.allowlisted, scannedFiles, skippedFiles }
}
