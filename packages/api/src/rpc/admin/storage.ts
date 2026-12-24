import {
  adminStorageStartMigrationInput,
  adminStorageStatsOutputDto,
  storageMigrationStatusDto,
} from '../../contracts/admin/storage'
import { defineMutation, defineQuery } from '../define-procedure'

export const adminStorageContract = {
  stats: defineQuery().output(adminStorageStatsOutputDto),
  migrationStatus: defineQuery().output(storageMigrationStatusDto),
  startMigration: defineMutation().input(adminStorageStartMigrationInput).output(storageMigrationStatusDto),
  cancelMigration: defineMutation().output(storageMigrationStatusDto),
  resumeMigration: defineMutation().output(storageMigrationStatusDto),
}
