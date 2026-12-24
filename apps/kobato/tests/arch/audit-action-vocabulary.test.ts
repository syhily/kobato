import type { Assert, Equals } from '@kobato/api/floor/utils/type-equals'

import { AUDIT_ACTIONS, type AuditAction } from '@kobato/api/contracts/admin/audit'
import {
  callArgumentsOf,
  identifierNameOf,
  isAstNode,
  lineStartsOf,
  parseAst,
  positionAt,
  scanSources,
  walkAst,
  type AstNode,
  type ScanViolation,
} from '@tests/arch/ast-walk'
import { importsOf } from '@tests/arch/repo-imports'
import { resolveImport } from '@tests/arch/workspace-specifier'
import { describe, expect, it } from 'vitest'

const RECORD_MODULE_PATH = 'packages/server/src/domains/audit/services/record.ts'
const RULE = 'audit-action-not-declared'
const SERVER_ROOT = 'packages/server/src/'

const DECLARED: ReadonlySet<string> = new Set(AUDIT_ACTIONS)

const PINNED_DERIVED_ACTIONS: readonly AuditAction[] = [
  'category_created',
  'category_deleted',
  'category_updated',
  'friend_created',
  'friend_deleted',
  'friend_updated',
  'page_created',
  'page_deleted',
  'page_draft_saved',
  'page_meta_updated',
  'page_published',
  'page_restored',
  'page_unpublished',
  'post_created',
  'post_deleted',
  'post_draft_saved',
  'post_meta_updated',
  'post_published',
  'post_restored',
  'post_unpublished',
  'tag_created',
  'tag_deleted',
  'tag_updated',
]

type _PinParity = Assert<Equals<AuditAction, (typeof AUDIT_ACTIONS)[number] | (typeof PINNED_DERIVED_ACTIONS)[number]>>

interface RecorderScan {
  readonly violations: ScanViolation[]
  readonly literals: readonly string[]
  readonly sites: number
}

function recorderNames(file: string): ReadonlySet<string> {
  const names = new Set<string>()
  for (const occurrence of importsOf(file)) {
    if (resolveImport(file, occurrence.specifier) === RECORD_MODULE_PATH) {
      for (const binding of occurrence.bindings) {
        names.add(binding)
      }
    }
  }
  return names
}

function literalValuesOf(node: unknown): readonly string[] {
  if (!isAstNode(node)) {
    return []
  }
  if (node.type === 'Literal') {
    return typeof node.value === 'string' ? [node.value] : []
  }
  if (node.type === 'ConditionalExpression') {
    return [...literalValuesOf(node.consequent), ...literalValuesOf(node.alternate)]
  }
  return []
}

function actionLiteralsOf(call: AstNode): readonly string[] {
  const args = callArgumentsOf(call)
  for (let index = args.length - 1; index >= 0; index -= 1) {
    const arg = args[index]
    if (!isAstNode(arg) || arg.type !== 'ObjectExpression' || !Array.isArray(arg.properties)) {
      continue
    }
    for (const property of arg.properties) {
      if (isAstNode(property) && property.type === 'Property' && identifierNameOf(property.key) === 'action') {
        return literalValuesOf(property.value)
      }
    }
  }
  return []
}

function scanWithNames(source: string, file: string, names: ReadonlySet<string>): RecorderScan {
  const violations: ScanViolation[] = []
  const literals: string[] = []
  let sites = 0
  if (names.size === 0) {
    return { violations, literals, sites }
  }
  const lineStarts = lineStartsOf(source)
  walkAst(parseAst(file, source), undefined, {
    enter: (node) => {
      if (node.type !== 'CallExpression') {
        return
      }
      const callee = identifierNameOf(node.callee)
      if (callee === null || !names.has(callee)) {
        return
      }
      sites += 1
      for (const value of actionLiteralsOf(node)) {
        literals.push(value)
        if (!DECLARED.has(value)) {
          const { line, column } = positionAt(lineStarts, node.start)
          violations.push({ rule: RULE, file, line, column, text: value })
        }
      }
    },
  })
  return { violations, literals, sites }
}

function scanRecorderCalls(source: string, file: string): RecorderScan {
  return scanWithNames(source, file, recorderNames(file))
}

describe('audit action vocabulary parity', () => {
  const literals: string[] = []
  let sites = 0

  const result = scanSources({ roots: [SERVER_ROOT] }, (source, file) => {
    const scanned = scanRecorderCalls(source, file)
    sites += scanned.sites
    literals.push(...scanned.literals)
    return scanned.violations
  })

  it('scans the server, finds every recorder call and declares each literal action', () => {
    expect(
      result.violations,
      `undeclared audit actions: ${[...new Set(result.violations.map((violation) => violation.text))].join(', ')}`,
    ).toEqual([])
    expect(literals).toEqual(expect.arrayContaining(['login', 'otp_failed', 'storage_migration_cancelled']))
    expect(result.scannedFiles.length).toBeGreaterThan(100)
  })

  it('keeps the scanner honest and every declared literal emitted', () => {
    expect(sites).toBeGreaterThan(80)
    expect(new Set(literals).size).toBe(78)
    expect(
      AUDIT_ACTIONS.filter((action) => !new Set(literals).has(action)),
      'a declared literal action that no recorder emits is a phantom — drop it or restore its emit',
    ).toEqual([])
  })
})

describe('tripwires', () => {
  it('flags an undeclared literal action', () => {
    const scan = scanWithNames(
      [
        "import { recordAuditEventFromContext } from '@kobato/server/domains/audit/services/record'",
        'export function run(context: unknown) {',
        '  recordAuditEventFromContext(context, {',
        "    action: 'totally_made_up',",
        "    resourceType: 'widget',",
        '  })',
        '}',
      ].join('\n'),
      'fixture.ts',
      new Set(['recordAuditEventFromContext']),
    )
    expect(scan.violations).toEqual([expect.objectContaining({ rule: RULE, text: 'totally_made_up', line: 3 })])
    expect(scan.sites).toBe(1)
  })

  it('collects both branches of a ternary and honours lookup-table results without literals', () => {
    const scan = scanWithNames(
      [
        "import { recordAuditEventFromContext as record } from '@kobato/server/domains/audit/services/record'",
        'const actions = { created: "login", deleted: "logout" }',
        'export function run(context: unknown, create: boolean) {',
        '  record(context, {',
        '    action: create ? "login" : "widget_deleted_but_undeclared",',
        '    resourceType: "widget",',
        '  })',
        '  record(context, { action: actions.created, resourceType: "widget" })',
        '}',
      ].join('\n'),
      'fixture.ts',
      new Set(['record']),
    )
    expect(scan.violations.map((violation) => violation.text)).toEqual(['widget_deleted_but_undeclared'])
    expect([...scan.literals].sort()).toEqual(['login', 'widget_deleted_but_undeclared'])
    expect(scan.sites).toBe(2)
  })
})
