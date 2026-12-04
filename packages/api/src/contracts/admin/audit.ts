import { nullableVerbatimStringSchema, verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

const auditDetailsSchema: z.ZodType<Record<string, unknown> | null> = z.record(z.string(), z.json()).nullable()

export const auditLogItemDto = z.object({
  id: z.string().trim(),
  action: z.string().trim(),
  actorId: z.string().trim().nullable(),
  actorName: z.string().trim().nullable(),
  actorRole: z.string().trim().nullable(),
  resourceType: z.string().trim(),
  resourceId: z.string().trim().nullable(),
  details: auditDetailsSchema,
  detailsHtml: nullableVerbatimStringSchema,
  ipAddressMasked: z.string().trim().nullable(),
  userAgentMasked: z.string().trim().nullable(),
  createdAt: z.string().trim(),
})
export type AuditLogItemDto = z.output<typeof auditLogItemDto>

export const auditLogListInput = z.object({
  offset: z.int().min(0).default(0),
  limit: z.int().min(1).max(100).default(20),
  action: z.string().trim().max(50).optional(),
  resourceType: z.string().trim().max(50).optional(),
  actorId: z.string().trim().optional(),
  ip: z.string().trim().max(100).optional(),
  dateFrom: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  dateTo: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
})
export type AuditLogListInput = z.output<typeof auditLogListInput>

export const auditLogExportInput = auditLogListInput.omit({ offset: true, limit: true }).extend({
  includeFullIp: z.boolean().optional(),
})
export type AuditLogExportInput = z.output<typeof auditLogExportInput>

export const auditLogListOutput = z.object({
  items: z.array(auditLogItemDto),
  total: z.int(),
  hasMore: z.boolean(),
})
export type AuditLogListOutput = z.output<typeof auditLogListOutput>

export const auditLogActorDto = z.object({
  actorId: z.string().trim(),
  actorName: z.string().trim(),
  email: z.string().trim(),
})
export type AuditLogActorDto = z.output<typeof auditLogActorDto>

export const auditLogActorsOutput = z.array(auditLogActorDto)

export const auditLogExportOutput = verbatimStringSchema
export type AuditLogExportOutput = z.output<typeof auditLogExportOutput>
