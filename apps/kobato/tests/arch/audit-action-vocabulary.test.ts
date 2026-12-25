import type { Assert, Equals } from '@kobato/api/floor/utils/type-equals'

import { AUDIT_ACTIONS, type AuditAction } from '@kobato/api/contracts/admin/audit'
import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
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
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { AUDIT_ACTION_LABELS } from '@/ui/audit/filter-fields'

const uiMessagesEnUS = uiMessagesFor('en-US')
const uiMessagesZhCN = uiMessagesFor('zh-CN')

const RECORD_MODULE_PATH = 'packages/server/src/domains/audit/service.ts'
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

function auditMetaNames(file: string): ReadonlySet<string> {
  const names = new Set<string>()
  for (const occurrence of importsOf(file)) {
    if (resolveImport(file, occurrence.specifier) === 'packages/api/src/rpc/audit-meta.ts') {
      for (const binding of occurrence.bindings) {
        names.add(binding)
      }
    }
  }
  return names
}

function thirdArgActionLiterals(call: AstNode): readonly string[] {
  const args = callArgumentsOf(call)
  const spec = args[2]
  if (!isAstNode(spec) || spec.type !== 'ObjectExpression' || !Array.isArray(spec.properties)) {
    return []
  }
  for (const property of spec.properties) {
    if (isAstNode(property) && property.type === 'Property' && identifierNameOf(property.key) === 'action') {
      return literalValuesOf(property.value)
    }
  }
  return []
}

function scanWithNames(
  source: string,
  file: string,
  names: ReadonlySet<string>,
  metaNames: ReadonlySet<string> = new Set(),
): RecorderScan {
  const violations: ScanViolation[] = []
  const literals: string[] = []
  let sites = 0
  if (names.size === 0 && metaNames.size === 0) {
    return { violations, literals, sites }
  }
  const lineStarts = lineStartsOf(source)
  walkAst(parseAst(file, source), undefined, {
    enter: (node) => {
      if (node.type !== 'CallExpression') {
        return
      }
      const callee = identifierNameOf(node.callee)
      if (callee === null) {
        return
      }
      let found: readonly string[] = []
      if (names.has(callee)) {
        sites += 1
        found = actionLiteralsOf(node)
      } else if (metaNames.has(callee)) {
        sites += 1
        found = thirdArgActionLiterals(node)
      }
      for (const value of found) {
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
  return scanWithNames(source, file, recorderNames(file), auditMetaNames(file))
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

  it('maps every declared AuditAction to a real i18n label in both English and Chinese', () => {
    const entries = Object.entries(AUDIT_ACTION_LABELS)
    expect(entries.length).toBeGreaterThan(60)
    for (const [action, labelKey] of entries) {
      expect(labelKey in uiMessagesEnUS, `missing en-US message for audit action ${action}`).toBe(true)
      expect(labelKey in uiMessagesZhCN, `missing zh-CN message for audit action ${action}`).toBe(true)
    }
    expect(sites).toBeGreaterThan(30)
  })

  it('flags undeclared literal actions in auditMeta specs via a positive probe', () => {
    const scan = scanWithNames(
      [
        "import { auditMeta } from '@kobato/api/rpc/audit-meta'",
        "import z from 'zod'",
        'export const proc = {}',
        "auditMeta(z.object({}), z.object({}), { resourceType: 'tag', action: 'made_up_meta_action' })",
      ].join('\n'),
      'fixture-meta.ts',
      new Set(),
      new Set(['auditMeta']),
    )
    expect(scan.violations).toEqual([expect.objectContaining({ rule: RULE, text: 'made_up_meta_action' })])
  })
})

describe('tripwires', () => {
  it('flags an undeclared literal action', () => {
    const scan = scanWithNames(
      [
        "import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'",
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
        "import { recordAuditEventFromContext as record } from '@kobato/server/domains/audit/service'",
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

function readFileIfExists(path: string): string {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return ''
  }
}

function metaActionLiterals(contractSource: string): Set<string> {
  const actions = new Set<string>()
  for (const m of contractSource.matchAll(/action:\s*'([^']+)'/g)) {
    if (m[1] !== undefined) {
      actions.add(m[1])
    }
  }
  return actions
}

function controllerActionLiterals(controllerSource: string): Set<string> {
  const actions = new Set<string>()
  for (const m of controllerSource.matchAll(/recordAuditEventFromContext\([\s\S]*?action:\s*'([^']+)'/g)) {
    if (m[1] !== undefined) {
      actions.add(m[1])
    }
  }
  return actions
}

describe('meta-declared audit never double-emits the same action from the handler', () => {
  it('positive probe catches overlapping action literals', () => {
    const meta = metaActionLiterals("auditMeta(in, out, { action: 'tag_created' })")
    const manual = controllerActionLiterals("recordAuditEventFromContext(context, { action: 'tag_created' })")
    expect([...meta].filter((a) => manual.has(a))).toEqual(['tag_created'])
    const otherManual = controllerActionLiterals("recordAuditEventFromContext(context, { action: 'font_uploaded' })")
    expect([...meta].filter((a) => otherManual.has(a))).toEqual([])
  })

  it('no action literal is both declared in contract auditMeta and hand-written in its controller', () => {
    const offenders: string[] = []
    for (const file of scanSources({ roots: ['packages/server/src/http/controllers/admin/'] }, () => []).scannedFiles) {
      const name = file.split('/').pop()!.replace('.controller.ts', '')
      const cs = readFileIfExists(`packages/api/src/rpc/admin/${name}.ts`)
      const ctrls = readFileIfExists(file)
      if (cs === '' || ctrls === '') {
        continue
      }
      const metaActions = metaActionLiterals(cs)
      const manualActions = controllerActionLiterals(ctrls)
      const overlap = [...metaActions].filter((a) => manualActions.has(a))
      if (overlap.length > 0) {
        offenders.push(`${file}: ${overlap.join(',')}`)
      }
    }
    expect(offenders).toEqual([])
  })
})
