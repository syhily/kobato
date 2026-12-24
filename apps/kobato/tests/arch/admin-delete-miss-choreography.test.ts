import { readSource, walkFiles } from '@tests/arch/repo-files'
import { describe, expect, it } from 'vitest'

const ADMIN_CONTROLLERS_DIR = 'packages/server/src/http/controllers/admin'

const GUARD_LINE = /^\s*if \(!.+\) \{$/
const THROW_LINE = /^\s*throw localizedOrpcError\(/
const CLOSE_LINE = /^\s*\}$/
const AUDIT_LINE = /\brecordAuditEventFromContext\(/
const NOT_FOUND_LITERAL = "'NOT_FOUND'"
const NOT_FOUND_OFFSETS: readonly number[] = [0, 1, 2, 3]

const DELETE_MISS_ALLOWLIST: Record<string, string> = {
  'packages/server/src/http/controllers/admin/comments.controller.ts':
    'editOne is an update-miss choreography: updateComment answers a boolean, the miss carries comments.error.updateFailed, and the verb returns { comment } — it is not the simple upsert/delete entity pair',
  'packages/server/src/http/controllers/admin/pages.controller.ts':
    'pages controller composes its own delete-miss and audit handlers explicitly',
  'packages/server/src/http/controllers/admin/posts.controller.ts':
    'posts controller composes its own delete-miss and audit handlers explicitly',
  'packages/server/src/http/controllers/admin/entity-shared.ts':
    'audited verb module: makeSimpleEntityVerbs owns the delete-miss-then-audit choreography for simple admin entities',
  'packages/server/src/http/controllers/admin/users-admin.controller.ts':
    'clearPasskeys guards the admin-user refetch that follows credential deletion (passkeys_cleared), not a simple entity delete miss',
}

function hasDeleteMissChoreography(source: string): boolean {
  const lines = source.split('\n')
  for (let index = 0; index + 3 < lines.length; index += 1) {
    if (!GUARD_LINE.test(lines[index]) || !THROW_LINE.test(lines[index + 1])) {
      continue
    }
    const markerAt = NOT_FOUND_OFFSETS.map((offset) => index + 1 + offset).find(
      (lineAt) => lineAt < lines.length && lines[lineAt].includes(NOT_FOUND_LITERAL),
    )
    if (markerAt === undefined) {
      continue
    }
    let closeAt: number | undefined
    for (let lineAt = markerAt + 1; lineAt <= lines.length - 2; lineAt += 1) {
      if (CLOSE_LINE.test(lines[lineAt])) {
        closeAt = lineAt
        break
      }
    }
    if (closeAt === undefined) {
      continue
    }
    if (AUDIT_LINE.test(lines[closeAt + 1])) {
      return true
    }
  }
  return false
}

describe('admin delete-miss choreography pin', () => {
  it('the detector recognizes the delete-miss-then-audit choreography', () => {
    expect(
      hasDeleteMissChoreography(
        [
          'const ok = await remove(context.db, idFromString(input.id), viewerOf(context))',
          'if (!ok) {',
          "  throw localizedOrpcError(context, 'NOT_FOUND', 'taxonomy.error.notFound', { entity: 'tag' })",
          '}',
          'recordAuditEventFromContext(context, {',
          "  action: 'tag_deleted',",
          '})',
        ].join('\n'),
      ),
    ).toBe(true)
    expect(
      hasDeleteMissChoreography(
        [
          'const ok = await remove(context.db, idFromString(input.id), viewerOf(context))',
          'if (!ok) {',
          '  throw localizedOrpcError(',
          '    context,',
          "    'NOT_FOUND',",
          "    'taxonomy.error.notFoundWithAnIdentifierLongEnoughToWrapPastPrintWidth',",
          '    {',
          "      entity: 'tag',",
          "      detail: 'extra',",
          '    },',
          '  )',
          '}',
          'recordAuditEventFromContext(context, {',
          "  action: 'tag_deleted',",
          '})',
        ].join('\n'),
      ),
    ).toBe(true)
    expect(
      hasDeleteMissChoreography(
        [
          'const ok = await remove(context.db, 9)',
          'if (!ok) {',
          '  throw localizedOrpcError(',
          '    context,',
          "    'GONE',",
          "    'x.error.goneWithAnIdentifierLongEnoughToWrapPastPrintWidth',",
          '  )',
          '}',
          'recordAuditEventFromContext(context, {',
          '})',
        ].join('\n'),
      ),
    ).toBe(false)
    expect(
      hasDeleteMissChoreography(
        [
          'const ok = await remove(context.db, 9)',
          'if (!ok) {',
          "  throw localizedOrpcError(context, 'NOT_FOUND', 'x.error.notFound')",
          '}',
          "log.error('unexpected')",
          'recordAuditEventFromContext(context, {',
          '})',
        ].join('\n'),
      ),
    ).toBe(false)
    expect(
      hasDeleteMissChoreography(
        [
          'const ok = await remove(context.db, 9)',
          'if (!ok) {',
          "  throw localizedOrpcError(context, 'GONE', 'x.error.notFound')",
          '}',
          'recordAuditEventFromContext(context, {',
          '})',
        ].join('\n'),
      ),
    ).toBe(false)
    expect(
      hasDeleteMissChoreography(
        [
          'const ok = await remove(context.db, 9)',
          'if (ok === false) {',
          "  throw localizedOrpcError(context, 'NOT_FOUND', 'x.error.notFound')",
          '}',
          'recordAuditEventFromContext(context, {',
          '})',
        ].join('\n'),
      ),
    ).toBe(false)
  })

  it('the delete-miss-then-audit choreography appears only in the allowlisted files', () => {
    const matches = walkFiles(ADMIN_CONTROLLERS_DIR, { extensions: ['.ts'] }).filter((file) =>
      hasDeleteMissChoreography(readSource(file)),
    )
    expect(
      matches,
      'the delete-miss-then-audit choreography is verb-module-owned — add a file to DELETE_MISS_ALLOWLIST only after auditing why the file hand-rolls the guard again',
    ).toEqual(Object.keys(DELETE_MISS_ALLOWLIST).sort())
  })
})
