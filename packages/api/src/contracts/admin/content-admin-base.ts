import {
  idString,
  isoDateTime,
  nullableIdString,
  nullableIsoDateTime,
  optionalSafeBoolean,
} from '@kobato/api/contracts/primitives'
import { CONTENT_LANGUAGE_MAX_LENGTH } from '@kobato/api/floor/i18n/content-language'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/, 'Invalid slug')

export const contentLanguageField = z.string().trim().max(CONTENT_LANGUAGE_MAX_LENGTH).nullish()

export const upsertMetaBaseSchema = z.object({
  id: z.string().trim().min(1).optional(),
  slug: slugSchema.optional(),
  title: z.string().trim().min(1).max(200),
  summary: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((value) => value ?? ''),
  cover: z.string().trim().max(500).default(''),
  og: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((value) => (value === undefined || value === '' ? null : value)),
  published: optionalSafeBoolean,
  commentsEnabled: optionalSafeBoolean,
  webmentionsEnabled: optionalSafeBoolean,
  showToc: optionalSafeBoolean,
  showUpdated: optionalSafeBoolean,
  contentLanguage: contentLanguageField,
  publishedAt: z.iso.datetime({ offset: true }).nullish(),
})
export type UpsertMetaBaseInput = z.output<typeof upsertMetaBaseSchema>
export type UpsertMetaBaseSchemaInput = z.input<typeof upsertMetaBaseSchema>

export type ContentMetaFieldKey = Exclude<keyof UpsertMetaBaseInput, 'id'>
export type ContentMetaInputFields = Omit<UpsertMetaBaseInput, 'id'>
export type ContentMetaDtoFields = Pick<AdminMetaBaseDto, ContentMetaFieldKey>

export const adminMetaBaseDto = z.object({
  id: idString,
  slug: z.string().trim(),
  title: z.string().trim(),
  summary: verbatimStringSchema,
  cover: z.string().trim(),
  og: z.string().trim().nullable(),
  published: z.boolean(),
  commentsEnabled: z.boolean(),
  webmentionsEnabled: z.boolean(),
  showToc: z.boolean(),
  showUpdated: z.boolean(),
  contentLanguage: z.string().trim().nullable(),
  publishedAt: isoDateTime,
  publishedRevisionId: nullableIdString,
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
  deletedAt: nullableIsoDateTime,
  authorId: nullableIdString,
  authorName: z.string().trim().nullable(),
  commentCount: z.int().nonnegative(),
  commentPublicId: z.string().trim(),
})
export type AdminMetaBaseDto = z.output<typeof adminMetaBaseDto>
