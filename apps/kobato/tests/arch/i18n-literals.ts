import { isKnownLocaleValue } from '@kobato/api/floor/i18n/locales'
import {
  applyAllowlist as walkerApplyAllowlist,
  callArgumentsOf,
  exactTextOf,
  identifierNameOf,
  isAstNode,
  lineStartsOf,
  literalTextOf,
  parseAst,
  pushViolation,
  scanSources,
  templateTextOf,
  walkAst,
  type AstNode,
  type AstWalkRules,
  type ScanAllowlistEntry as WalkerAllowlistEntry,
  type ScanViolation as WalkerScanViolation,
  type SourceScanOptions,
  type SourceScanResult,
  type ViolationContext,
} from '@tests/arch/ast-walk'

export type ScanRule =
  | 'jsx-text'
  | 'jsx-attribute'
  | 'title-meta'
  | 'toast'
  | 'domain-error'
  | 'to-locale'
  | 'hardcoded-locale'
  | 'han-literal'

export type ScanViolation = WalkerScanViolation<ScanRule>

export type ScanAllowlistEntry = WalkerAllowlistEntry<ScanRule>

export type ScanOptions = Omit<SourceScanOptions<ScanRule>, 'skip'>

export type ScanResult = SourceScanResult<ScanRule>

const COPY_TEXT =
  /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF]/

const HAN_TEXT = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/

const COPY_STORE_PREFIXES = [
  'packages/api/src/floor/i18n/baseline/en-US/',
  'packages/api/src/floor/i18n/messages/ui/',
  'packages/server/src/floor/i18n/messages/server/',
  'packages/api/src/floor/i18n/inkling-labels/',
]

const COPY_STORE_FILES = new Set(['packages/api/src/floor/i18n/fallback-messages.ts'])

export function isContentStoreFile(file: string): boolean {
  return COPY_STORE_FILES.has(file)
}

function isHanCopyStore(file: string): boolean {
  return COPY_STORE_PREFIXES.some((prefix) => file.startsWith(prefix))
}

const COPY_ATTRIBUTES = new Set(['aria-label', 'placeholder', 'title', 'alt'])

const MESSAGE_ID = /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9]+)+$/

interface I18nWalkContext extends ViolationContext<ScanRule> {
  hanCoveredNodes: WeakSet<object>
  hanCopyStore: boolean
  jsxCopyCovered: boolean
}

function expressionCopyTexts(node: unknown, out: string[] = []): string[] {
  if (!isAstNode(node)) {
    return out
  }
  switch (node.type) {
    case 'Literal':
      if (typeof node.value === 'string' && COPY_TEXT.test(node.value)) {
        out.push(node.value)
      }
      return out
    case 'TemplateLiteral': {
      const text = literalTextOf(node)
      if (text !== null && COPY_TEXT.test(text)) {
        out.push(text)
      }
      return out
    }
    case 'ConditionalExpression':
      expressionCopyTexts(node.consequent, out)
      expressionCopyTexts(node.alternate, out)
      return out
    case 'LogicalExpression':
      expressionCopyTexts(node.right, out)
      return out
    case 'BinaryExpression':
      if (node.operator === '+') {
        expressionCopyTexts(node.left, out)
        expressionCopyTexts(node.right, out)
      }
      return out
    case 'ParenthesizedExpression':
    case 'JSXExpressionContainer':
    case 'TSAsExpression':
    case 'TSNonNullExpression':
      return expressionCopyTexts(node.expression, out)
    default:
      return out
  }
}

function isAbsentLocaleArgument(argument: unknown): boolean {
  if (!isAstNode(argument)) {
    return true
  }
  if (argument.type === 'Identifier' && argument.name === 'undefined') {
    return true
  }
  if (argument.type === 'UnaryExpression' && argument.operator === 'void') {
    return true
  }
  if (argument.type === 'ArrayExpression') {
    const elements = argument.elements
    return !Array.isArray(elements) || elements.length === 0
  }
  return false
}

function isJsxCopyBoundary(node: AstNode): boolean {
  return node.type === 'JSXElement' || node.type === 'JSXFragment' || node.type === 'JSXAttribute'
}

const i18nRules: AstWalkRules<I18nWalkContext> = {
  enter: (node, ctx) => {
    switch (node.type) {
      case 'JSXText': {
        const value = typeof node.value === 'string' ? node.value : ''
        if (value.trim() !== '' && COPY_TEXT.test(value)) {
          pushViolation(ctx, 'jsx-text', node, value.trim())
        }
        break
      }
      case 'JSXElement':
      case 'JSXFragment': {
        const children = node.children
        if (Array.isArray(children)) {
          for (const child of children) {
            if (isAstNode(child) && child.type === 'JSXExpressionContainer') {
              for (const text of expressionCopyTexts(child.expression)) {
                pushViolation(ctx, 'jsx-text', child, text)
              }
            }
          }
        }
        break
      }
      case 'JSXAttribute': {
        const name = identifierNameOf(node.name)
        if (name === null || !COPY_ATTRIBUTES.has(name)) {
          break
        }
        const value = node.value
        const expression = isAstNode(value) && value.type === 'JSXExpressionContainer' ? value.expression : value
        for (const text of expressionCopyTexts(expression)) {
          pushViolation(ctx, 'jsx-attribute', node, text)
        }
        break
      }
      case 'CallExpression': {
        const args = callArgumentsOf(node)
        const callee = node.callee
        const calleeName = identifierNameOf(callee)
        if (calleeName === 'titleMeta') {
          const text = literalTextOf(args[0])
          if (text !== null && !MESSAGE_ID.test(text.trim())) {
            pushViolation(ctx, 'title-meta', node, text)
            if (isAstNode(args[0])) {
              ctx.hanCoveredNodes.add(args[0])
            }
          }
        }
        if (isAstNode(callee) && callee.type === 'MemberExpression') {
          const objectName = identifierNameOf(callee.object)
          const propertyName = identifierNameOf(callee.property)
          if (objectName === 'toast') {
            const text = literalTextOf(args[0])
            if (text !== null && COPY_TEXT.test(text)) {
              pushViolation(ctx, 'toast', node, text)
              if (isAstNode(args[0])) {
                ctx.hanCoveredNodes.add(args[0])
              }
            }
          }
          if (propertyName !== null && propertyName.startsWith('toLocale') && isAbsentLocaleArgument(args[0])) {
            pushViolation(ctx, 'to-locale', node, `${objectName ?? '…'}.${propertyName}()`)
          }
        }
        break
      }
      case 'NewExpression': {
        if (identifierNameOf(node.callee) === 'DomainError') {
          const messageArg = callArgumentsOf(node)[1]
          const text = literalTextOf(messageArg)
          if (text !== null && COPY_TEXT.test(text)) {
            pushViolation(ctx, 'domain-error', node, text)
            if (isAstNode(messageArg)) {
              ctx.hanCoveredNodes.add(messageArg)
            }
          }
        }
        break
      }
      case 'Literal': {
        if (typeof node.value !== 'string') {
          break
        }
        if (isKnownLocaleValue(node.value) && node.value.trim() !== '') {
          pushViolation(ctx, 'hardcoded-locale', node, node.value)
        }
        if (!ctx.hanCopyStore && !ctx.jsxCopyCovered && !ctx.hanCoveredNodes.has(node) && HAN_TEXT.test(node.value)) {
          pushViolation(ctx, 'han-literal', node, node.value)
        }
        break
      }
      case 'TemplateLiteral': {
        const text = exactTextOf(node)
        if (text !== null && text.trim() !== '' && isKnownLocaleValue(text)) {
          pushViolation(ctx, 'hardcoded-locale', node, text)
        }
        const rendered = templateTextOf(node)?.text ?? null
        if (
          !ctx.hanCopyStore &&
          !ctx.jsxCopyCovered &&
          !ctx.hanCoveredNodes.has(node) &&
          rendered !== null &&
          HAN_TEXT.test(rendered)
        ) {
          pushViolation(ctx, 'han-literal', node, rendered)
        }
        break
      }
    }
  },
  childContext: (node, ctx) => (isJsxCopyBoundary(node) ? { ...ctx, jsxCopyCovered: true } : ctx),
}

export function scanSourceForI18nLiterals(source: string, file: string): ScanViolation[] {
  if (isContentStoreFile(file)) {
    return []
  }
  const violations: ScanViolation[] = []
  walkAst(
    parseAst(file, source),
    {
      lineStarts: lineStartsOf(source),
      file,
      violations,
      hanCoveredNodes: new WeakSet(),
      hanCopyStore: isHanCopyStore(file),
      jsxCopyCovered: false,
    },
    i18nRules,
  )
  return violations
}

export function applyAllowlist(
  violations: readonly ScanViolation[],
  allowlist: readonly ScanAllowlistEntry[],
): { violations: ScanViolation[]; allowlisted: ScanViolation[] } {
  return walkerApplyAllowlist(violations, allowlist)
}

export function scanI18nLiterals(options: ScanOptions): ScanResult {
  return scanSources({ ...options, skip: isContentStoreFile }, scanSourceForI18nLiterals)
}
