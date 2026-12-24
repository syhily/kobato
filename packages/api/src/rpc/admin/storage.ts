import {
  adminStorageStartMigrationInput,
  adminStorageStatsOutputDto,
  storageMigrationStatusDto,
} from '@kobato/api/contracts/admin/storage'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminStorageContract = {
  stats: defineQuery().output(adminStorageStatsOutputDto),
  migrationStatus: defineQuery().output(storageMigrationStatusDto),
  startMigration: defineMutation().input(adminStorageStartMigrationInput).output(storageMigrationStatusDto),
  cancelMigration: defineMutation().output(storageMigrationStatusDto),
  resumeMigration: defineMutation().output(storageMigrationStatusDto),
}
