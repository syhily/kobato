import {
  callArgumentsOf,
  identifierNameOf,
  isAstNode,
  lineStartsOf,
  parseAst,
  pushViolation,
  scanSources,
  templateTextOf,
  walkAst,
  type AstNode,
  type AstWalkRules,
  type ScanAllowlistEntry,
  type ScanViolation as WalkerScanViolation,
  type SourceScanOptions,
  type SourceScanResult,
  type ViolationContext,
} from '@tests/arch/ast-walk'
import { resolveImport } from '@tests/arch/workspace-specifier'

export type LogMessageRule = 'dynamic-message' | 'marker-message' | 'dynamic-option-message'

export type LogMessageViolation = WalkerScanViolation<LogMessageRule>

export type LogMessageAllowlistEntry = ScanAllowlistEntry<LogMessageRule>

export type LogMessageScanOptions = Omit<SourceScanOptions<LogMessageRule>, 'skip'>

export type LogMessageScanResult = SourceScanResult<LogMessageRule>

const LOG_METHODS: ReadonlySet<string> = new Set(['debug', 'info', 'warn', 'error', 'fatal'])

const OPTION_MESSAGE_KEYS: ReadonlySet<string> = new Set(['logMessage', 'rowThrewMessage'])

const MESSAGE_MARKERS: readonly string[] = ['{E}', '{/E}', '[REDACTED]']

const NON_LOGGER_RECEIVER_IDENTIFIERS: ReadonlySet<string> = new Set(['console', 'controller'])

interface LiteralMessage {
  text: string
  static: boolean
}

interface LogWalkContext extends ViolationContext<LogMessageRule> {
  source: string
  pinoRootNames: ReadonlySet<string>
}

function memberName(node: AstNode): string | null {
  if (node.computed === true) {
    const property = node.property
    if (isAstNode(property) && property.type === 'Literal' && typeof property.value === 'string') {
      return property.value
    }
    return null
  }
  return identifierNameOf(node.property)
}

function unwrapExpression(node: unknown): AstNode | null {
  let current: unknown = node
  while (isAstNode(current)) {
    switch (current.type) {
      case 'TSAsExpression':
      case 'TSSatisfiesExpression':
      case 'TSNonNullExpression':
      case 'ParenthesizedExpression':
        current = current.expression
        continue
      default:
        return current
    }
  }
  return null
}

function literalMessage(node: unknown): LiteralMessage | null {
  const expression = unwrapExpression(node)
  if (expression === null) {
    return null
  }
  if (expression.type === 'Literal') {
    return typeof expression.value === 'string' ? { text: expression.value, static: true } : null
  }
  if (expression.type !== 'TemplateLiteral') {
    return null
  }
  const template = templateTextOf(expression)
  return template === null ? null : { text: template.text, static: !template.interpolated }
}

function hasMarker(text: string): boolean {
  return MESSAGE_MARKERS.some((marker) => text.includes(marker))
}

function isNonLoggerReceiver(node: unknown): boolean {
  if (!isAstNode(node)) {
    return false
  }
  if (node.type === 'Identifier') {
    return typeof node.name === 'string' && NON_LOGGER_RECEIVER_IDENTIFIERS.has(node.name)
  }
  if (node.type === 'ThisExpression') {
    return true
  }
  if (node.type === 'MemberExpression') {
    return memberName(node) === 'console'
  }
  return false
}

function propertyKeyName(node: AstNode): string | null {
  const key = node.key
  if (isAstNode(key) && key.type === 'Literal' && typeof key.value === 'string') {
    return key.value
  }
  return identifierNameOf(key)
}

function violationText(ctx: LogWalkContext, node: AstNode): string {
  return ctx.source.slice(node.start, node.end)
}

function checkMessage(ctx: LogWalkContext, node: AstNode): void {
  const message = literalMessage(node)
  if (!message?.static) {
    pushViolation(ctx, 'dynamic-message', node, violationText(ctx, node))
    return
  }
  if (hasMarker(message.text)) {
    pushViolation(ctx, 'marker-message', node, violationText(ctx, node))
  }
}

function checkPinoMessage(ctx: LogWalkContext, args: readonly unknown[]): void {
  const first = args[0]
  if (!isAstNode(first)) {
    return
  }
  const head = unwrapExpression(first)
  if (head?.type === 'ObjectExpression') {
    const message = args[1]
    if (!isAstNode(message)) {
      pushViolation(ctx, 'dynamic-message', first, violationText(ctx, first))
      return
    }
    checkMessage(ctx, message)
    return
  }
  checkMessage(ctx, first)
}

function checkOptionProperty(ctx: LogWalkContext, node: AstNode): void {
  const key = propertyKeyName(node)
  if (key === null || !OPTION_MESSAGE_KEYS.has(key)) {
    return
  }
  const value = node.value
  if (!isAstNode(value)) {
    return
  }
  const message = literalMessage(value)
  if (!message?.static) {
    pushViolation(ctx, 'dynamic-option-message', value, violationText(ctx, value))
    return
  }
  if (hasMarker(message.text)) {
    pushViolation(ctx, 'marker-message', value, violationText(ctx, value))
  }
}

const logRules: AstWalkRules<LogWalkContext> = {
  enter: (node, ctx) => {
    switch (node.type) {
      case 'CallExpression': {
        const callee = node.callee
        if (isAstNode(callee) && callee.type === 'MemberExpression') {
          const method = memberName(callee)
          if (method !== null && LOG_METHODS.has(method) && !isNonLoggerReceiver(callee.object)) {
            const args = callArgumentsOf(node)
            const receiver = callee.object
            if (
              isAstNode(receiver) &&
              receiver.type === 'Identifier' &&
              typeof receiver.name === 'string' &&
              ctx.pinoRootNames.has(receiver.name)
            ) {
              checkPinoMessage(ctx, args)
            } else {
              const message = args[0]
              if (isAstNode(message)) {
                checkMessage(ctx, message)
              }
            }
          }
        }
        break
      }
      case 'Property':
      case 'PropertyDefinition':
        checkOptionProperty(ctx, node)
        break
    }
  },
}

function collectPinoRootNames(program: AstNode, file: string): Set<string> {
  const names = new Set<string>()
  const body = program.body
  if (!Array.isArray(body)) {
    return names
  }
  for (const statement of body) {
    if (!isAstNode(statement) || statement.type !== 'ImportDeclaration') {
      continue
    }
    const source = statement.source
    if (
      !isAstNode(source) ||
      typeof source.value !== 'string' ||
      resolveImport(file, source.value) !== 'packages/server/src/infra/logger.ts'
    ) {
      continue
    }
    const specifiers = statement.specifiers
    if (!Array.isArray(specifiers)) {
      continue
    }
    for (const specifier of specifiers) {
      if (!isAstNode(specifier) || specifier.type !== 'ImportSpecifier') {
        continue
      }
      if (identifierNameOf(specifier.imported) !== 'root') {
        continue
      }
      const local = identifierNameOf(specifier.local)
      if (local !== null) {
        names.add(local)
      }
    }
  }
  return names
}

export function scanSourceForLogMessages(source: string, file: string): LogMessageViolation[] {
  const violations: LogMessageViolation[] = []
  const program = parseAst(file, source)
  walkAst(
    program,
    {
      source,
      file,
      lineStarts: lineStartsOf(source),
      violations,
      pinoRootNames: collectPinoRootNames(program, file),
    },
    logRules,
  )
  return violations
}

export function scanLogMessages(options: LogMessageScanOptions): LogMessageScanResult {
  return scanSources(options, scanSourceForLogMessages)
}
