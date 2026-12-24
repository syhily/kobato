import {
  STORAGE_ENDPOINT_HTTPS_MESSAGE,
  STORAGE_URL_TEMPLATE_MESSAGE,
  isSafeStorageEndpoint,
  isSafeStorageUrlTemplate,
} from '@kobato/api/floor/settings/sections/assets'
import { isMemberOf } from '@kobato/api/floor/utils/type-guards'
import z from 'zod'

export const STORAGE_MIGRATION_IN_FLIGHT_PHASES = ['copying', 'switching', 'catching-up'] as const
export type StorageMigrationInFlightPhase = (typeof STORAGE_MIGRATION_IN_FLIGHT_PHASES)[number]

export const STORAGE_MIGRATION_PERSISTED_PHASES = [
  ...STORAGE_MIGRATION_IN_FLIGHT_PHASES,
  'completed',
  'failed',
  'cancelled',
] as const
export type StorageMigrationPersistedPhase = (typeof STORAGE_MIGRATION_PERSISTED_PHASES)[number]

export function isStorageMigrationInFlightPhase(phase: string): phase is StorageMigrationInFlightPhase {
  return isMemberOf(STORAGE_MIGRATION_IN_FLIGHT_PHASES, phase)
}

export const storageMigrationPhaseDto = z.enum(['idle', ...STORAGE_MIGRATION_PERSISTED_PHASES, 'interrupted'])
export type StorageMigrationPhase = z.output<typeof storageMigrationPhaseDto>

export const STORAGE_MIGRATION_DIRECTIONS = ['local-to-s3', 's3-to-local', 's3-to-s3'] as const
export const storageMigrationDirectionDto = z.enum(STORAGE_MIGRATION_DIRECTIONS)
export type StorageMigrationDirection = (typeof STORAGE_MIGRATION_DIRECTIONS)[number]

export const storageMigrationVerificationDto = z.object({
  sourceCount: z.number(),
  sourceBytes: z.number(),
  targetCount: z.number(),
  targetBytes: z.number(),
  matches: z.boolean(),
  checkedAt: z.string().trim(),
})
export type StorageMigrationVerification = z.output<typeof storageMigrationVerificationDto>

export const storageMigrationStatusDto = z.object({
  phase: storageMigrationPhaseDto,
  direction: storageMigrationDirectionDto.nullable(),
  target: z.object({ bucket: z.string().trim(), endpoint: z.string().trim() }).nullable(),
  copiedObjects: z.number(),
  copiedBytes: z.number(),
  skippedObjects: z.number(),
  error: z.string().trim().nullable(),
  verification: storageMigrationVerificationDto.nullable(),
  startedAt: z.string().trim().nullable(),
  updatedAt: z.string().trim().nullable(),
  finishedAt: z.string().trim().nullable(),
})
export type StorageMigrationStatus = z.output<typeof storageMigrationStatusDto>

export const adminStorageStatsOutputDto = z.object({
  s3Primary: z.boolean(),
  images: z.number(),
  music: z.number(),
  branding: z.number(),
  backups: z.number(),
})
export type AdminStorageStatsOutput = z.output<typeof adminStorageStatsOutputDto>

export const adminStorageS3TargetConfigInput = z
  .object({
    endpoint: z.url(),
    region: z.string().trim().min(1).max(60),
    bucket: z.string().trim().min(1).max(120),
    accessKeyId: z.string().trim().min(1).max(255),
    secretAccessKey: z.string().trim().min(1).max(512),
    forcePathStyle: z.boolean(),
    urlTemplate: z.string().trim().max(500),
  })
  .superRefine((value, ctx) => {
    if (!isSafeStorageEndpoint(value.endpoint)) {
      ctx.addIssue({ code: 'custom', path: ['endpoint'], message: STORAGE_ENDPOINT_HTTPS_MESSAGE })
    }
    if (!isSafeStorageUrlTemplate(value.urlTemplate)) {
      ctx.addIssue({ code: 'custom', path: ['urlTemplate'], message: STORAGE_URL_TEMPLATE_MESSAGE })
    }
  })
export type AdminStorageS3TargetConfigInput = z.output<typeof adminStorageS3TargetConfigInput>

export const adminStorageStartMigrationInput = z.discriminatedUnion('target', [
  z.object({ target: z.literal('local') }),
  z.object({ target: z.literal('s3'), config: adminStorageS3TargetConfigInput }),
])
export type AdminStorageStartMigrationInput = z.output<typeof adminStorageStartMigrationInput>
