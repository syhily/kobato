import {
  adminStorageStartMigrationInput,
  adminStorageStatsOutputDto,
  storageMigrationStatusDto,
} from '@kobato/api/contracts/admin/storage'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminStorageContract = {
  stats: defineQuery({ access: 'admin' }).output(adminStorageStatsOutputDto),
  migrationStatus: defineQuery({ access: 'admin' }).output(storageMigrationStatusDto),
  startMigration: defineMutation({ access: 'admin' })
    .input(adminStorageStartMigrationInput)
    .output(storageMigrationStatusDto),
  cancelMigration: defineMutation({ access: 'admin' }).output(storageMigrationStatusDto),
  resumeMigration: defineMutation({ access: 'admin' }).output(storageMigrationStatusDto),
}
