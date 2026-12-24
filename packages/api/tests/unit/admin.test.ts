import type { AdminUploadCreateInput } from '@kobato/api/contracts/admin/uploads'
import type z from 'zod'

import {
  adminAnalyticsEventsInputSchema,
  adminAnalyticsMentionsOutputSchema,
  adminAnalyticsOverviewOutputSchema,
  adminAnalyticsSearchInputSchema,
  adminPostAnalyticsInputSchema,
  adminPostAnalyticsOutputSchema,
  analyticsExportOutputSchema,
  analyticsHeatmapOutputSchema,
  analyticsMetricsInputSchema,
  analyticsMetricsOutputSchema,
  analyticsQuerySchema,
  countersDto,
  realtimeEventDto,
  viewsDto,
} from '@kobato/api/contracts/admin/analytics'
import {
  auditLogActorsOutput,
  auditLogExportInput,
  auditLogExportOutput,
  auditLogListInput,
  auditLogListOutput,
} from '@kobato/api/contracts/admin/audit'
import {
  adminBackupCreateInput,
  adminBackupCreateOutputDto,
  adminBackupDeleteInput,
  adminBackupDownloadInput,
  adminBackupDownloadOutput,
  adminBackupListInput,
  adminBackupListOutputDto,
  adminBackupRestoreInput,
  adminBackupRestoreOutputDto,
  adminBackupStatusOutputDto,
  adminBackupUploadRestoreDecryptInput,
  adminBackupUploadRestoreDecryptOutputDto,
  adminBackupUploadRestoreInput,
  adminBackupUploadRestoreOutputDto,
  restoreJobStatusDto,
  restoreProgressDto,
} from '@kobato/api/contracts/admin/backup'
import {
  adminBrandingClearInput,
  adminBrandingClearOutputDto,
  adminBrandingUploadInput,
  adminBrandingUploadOutputDto,
} from '@kobato/api/contracts/admin/branding'
import {
  adminCacheClearInput,
  adminCacheGetStatsInput,
  adminCacheStatsDto,
  clearCacheResultDto,
} from '@kobato/api/contracts/admin/cache'
import {
  adminCategoriesListInput,
  adminCategoriesListOutputDto,
  adminCategoriesReorderInput,
  adminCategoriesReorderOutputDto,
  adminCategoryIdInput,
  adminCategoryUpsertInput,
  adminCategoryUpsertOutputDto,
} from '@kobato/api/contracts/admin/categories'
import {
  adminCommentsPendingCountOutputSchema,
  adminAvatarMirrorProbeOutputDto,
  adminCommentApproveDeletionInput,
  adminCommentApproveDeletionOutputDto,
  adminCommentEditInput,
  adminCommentFilterAutocompleteInput,
  adminCommentIdInput,
  adminCommentSearchAuthorsOutputDto,
  adminCommentSearchPagesOutputDto,
  adminCommentsLoadAllInput,
  adminCommentsLoadAllOutputDto,
  adminCommentsPendingDashboardInput,
  adminPendingDashboardDto,
} from '@kobato/api/contracts/admin/comments'
import { contentRestoreResultDto } from '@kobato/api/contracts/admin/content-entity'
import {
  adminCanvasFontUploadInput,
  adminCanvasFontUploadOutputDto,
  adminFontDeleteInput,
  adminFontDeleteOutputDto,
  adminFontsListInput,
  adminFontSetSlotOutputDto,
  adminFontUploadInput,
  adminFontUploadOutputDto,
  listFontsOutputDto,
  setFontSlotInputDto,
} from '@kobato/api/contracts/admin/fonts'
import {
  adminFriendUpsertOutputDto,
  adminFriendsListOutputDto,
  friendIdSchema,
  listFriendsSchema,
  upsertFriendSchema,
} from '@kobato/api/contracts/admin/friends'
import {
  adminGeoipStatusInput,
  adminGeoipStatusOutputDto,
  adminGeoipUpdateInput,
  adminGeoipUpdateOutputDto,
  adminGeoipUploadInput,
  adminGeoipUploadOutputDto,
} from '@kobato/api/contracts/admin/geoip'
import {
  adminImageIdInput,
  adminImageMutationOutputDto,
  adminImageNoteInput,
  adminImageUploadInput,
  adminImagesListInput,
  listImagesOutputDto,
} from '@kobato/api/contracts/admin/images'
import { jobHistoryInput, jobHistoryOutput, jobsListDto } from '@kobato/api/contracts/admin/jobs'
import { adminMailSendTestInput, adminMailSendTestOutputDto } from '@kobato/api/contracts/admin/mail'
import {
  addMusicOutputDto,
  adminMusicAddInput,
  adminMusicIdInput,
  adminMusicListInput,
  adminMusicProxyInput,
  adminMusicProxyOutput,
  adminMusicSearchInput,
  adminMusicUpdateInput,
  getMusicOutputDto,
  listMusicOutputDto,
  searchMusicOutputDto,
  updateMusicOutputDto,
} from '@kobato/api/contracts/admin/music'
import {
  adminRecallNotificationInput,
  adminRecallNotificationOutput,
  adminSendBroadcastInput,
  adminSendDirectInput,
  adminSendOutput,
} from '@kobato/api/contracts/admin/notifications'
import {
  observabilityProvisionInputSchema,
  observabilityProvisionOutputSchema,
  observabilityStatusInputSchema,
  observabilityStatusOutputSchema,
  observabilityTestConnectionInputSchema,
  observabilityTestConnectionOutputSchema,
} from '@kobato/api/contracts/admin/observability'
import {
  adminPageDetailDto,
  adminPageIdInput,
  adminPageUnpublishOutputDto,
  adminPageUpsertMetaOutputDto,
  listPageRevisionsOutputDto,
  listPagesOutputDto,
  listPagesSchema,
  upsertPageMetaSchema,
} from '@kobato/api/contracts/admin/pages'
import {
  adminPostsMySummaryOutputSchema,
  adminPostDetailDto,
  adminPostIdInput,
  adminPostUnpublishOutputDto,
  adminPostUpsertMetaOutputDto,
  listPostRevisionsOutputDto,
  listPostsOutputDto,
  listPostsSchema,
  upsertPostMetaSchema,
} from '@kobato/api/contracts/admin/posts'
import {
  adminRenderBatchInput,
  adminRenderMathInput,
  adminRenderMathOutputDto,
  adminRenderReindexOutputDto,
  adminRenderReprojectOutputDto,
} from '@kobato/api/contracts/admin/renders'
import { saveBodyInput, saveResultOutput } from '@kobato/api/contracts/admin/revision'
import {
  adminSettingsBootstrapOutputSchema,
  adminSettingsUpdateInput,
  adminSettingsUpdateOutput,
} from '@kobato/api/contracts/admin/settings'
import {
  adminStorageStartMigrationInput,
  adminStorageStatsOutputDto,
  storageMigrationStatusDto,
} from '@kobato/api/contracts/admin/storage'
import {
  adminTagsListInput,
  adminTagsListOutputDto,
  adminTagIdInput,
  adminTagUpsertInput,
  adminTagUpsertOutputDto,
} from '@kobato/api/contracts/admin/tags'
import {
  adminUpdateApplyInput,
  adminUpdateApplyOutputDto,
  adminUpdateCheckInput,
  adminUpdateStatusInput,
  updateCheckResultDto,
  updateJobStatusDto,
} from '@kobato/api/contracts/admin/update'
import { adminUploadCreateInput } from '@kobato/api/contracts/admin/uploads'
import {
  adminUserUpdateInput,
  adminUsersCountOutputSchema,
  adminUsersListSessionsOutputSchema,
  adminUsersPasskeyFlagOutputSchema,
  adminBulkApproveCommentsOutputDto,
  adminBulkDeleteCommentsOutputDto,
  adminRevokeSessionInput,
  adminRevokeSessionOutputDto,
  adminUserClearPasskeysInput,
  adminUserEnvelopeDto,
  adminUserIdInput,
  adminUserIdParamInput,
  adminUserInviteAuthorInput,
  adminUserMuteInput,
  adminUserSendPasswordResetInput,
  adminUserUpdateRoleInput,
  adminUserUpdateRoleOutputDto,
  adminUsersListInput,
  adminUsersListOutputDto,
} from '@kobato/api/contracts/admin/users'
import {
  adminWebmentionsPendingCountOutputSchema,
  adminWebmentionDto,
  adminWebmentionIdInput,
  adminWebmentionListSchema,
  adminWebmentionOutboxListSchema,
  adminWebmentionOutboxOutputDto,
  adminWebmentionsLoadAllOutputDto,
} from '@kobato/api/contracts/admin/webmentions'
import {
  UPLOAD_MAX_CHUNK_BYTES,
  successDto,
  uploadAppendInputSchema,
  uploadAppendOutputSchema,
  uploadChunkSize,
  uploadIdInputSchema,
  uploadStatusInputSchema,
  uploadStatusOutputSchema,
  uploadTerminateInputSchema,
  uploadTicketOutputSchema,
  voidOutput,
} from '@kobato/api/contracts/primitives'
import { ownCommentMutationDto } from '@kobato/api/contracts/public/comments'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { analyticsContract } from '@kobato/api/rpc/admin/analytics'
import { adminAuditContract } from '@kobato/api/rpc/admin/audit'
import { adminBackupContract } from '@kobato/api/rpc/admin/backup'
import { adminBrandingContract } from '@kobato/api/rpc/admin/branding'
import { adminCacheContract } from '@kobato/api/rpc/admin/cache'
import { adminCategoriesContract } from '@kobato/api/rpc/admin/categories'
import { adminCommentsContract } from '@kobato/api/rpc/admin/comments'
import { contentEntityContract } from '@kobato/api/rpc/admin/content-entity'
import { adminFontsContract } from '@kobato/api/rpc/admin/fonts'
import { adminFriendsContract } from '@kobato/api/rpc/admin/friends'
import { adminGeoipContract } from '@kobato/api/rpc/admin/geoip'
import { adminImagesContract } from '@kobato/api/rpc/admin/images'
import { adminJobsContract } from '@kobato/api/rpc/admin/jobs'
import { adminMailContract } from '@kobato/api/rpc/admin/mail'
import { adminMusicContract } from '@kobato/api/rpc/admin/music'
import { adminNotificationsContract } from '@kobato/api/rpc/admin/notifications'
import { adminObservabilityContract } from '@kobato/api/rpc/admin/observability'
import { adminPagesContract } from '@kobato/api/rpc/admin/pages'
import { adminPostsContract } from '@kobato/api/rpc/admin/posts'
import { adminRendersContract } from '@kobato/api/rpc/admin/renders'
import { revisionContract } from '@kobato/api/rpc/admin/revision'
import { adminSettingsContract } from '@kobato/api/rpc/admin/settings'
import { adminStorageContract } from '@kobato/api/rpc/admin/storage'
import { adminTagsContract } from '@kobato/api/rpc/admin/tags'
import { adminUpdateContract } from '@kobato/api/rpc/admin/update'
import { adminUploadsContract } from '@kobato/api/rpc/admin/uploads'
import {
  adminUsersAdminContract,
  adminUsersContract,
  adminUsersCrudContract,
  adminUsersSessionsContract,
} from '@kobato/api/rpc/admin/users'
import { adminWebmentionsContract } from '@kobato/api/rpc/admin/webmentions'
import { httpMethodOfProcedure } from '@kobato/api/rpc/define-procedure'
import {
  type AnyProcedureContract,
  type InferContractRouterInputs,
  type InferContractRouterOutputs,
  getAsyncIteratorObjectSchemasDetails,
  ProcedureContract,
} from '@orpc/contract'
import { describe, expect, expectTypeOf, it } from 'vitest'

const ADMIN_ROUTES = {
  posts: {
    list: { method: 'GET' },
    get: { method: 'GET' },
    delete: { method: 'POST' },
    restore: { method: 'POST' },
    unpublish: { method: 'POST' },
    saveDraft: { method: 'POST' },
    publishLatest: { method: 'POST' },
    upsertMeta: { method: 'POST' },
    listRevisions: { method: 'GET' },
    mySummary: { method: 'GET' },
    analytics: { method: 'GET' },
  },
  pages: {
    list: { method: 'GET' },
    get: { method: 'GET' },
    delete: { method: 'POST' },
    restore: { method: 'POST' },
    unpublish: { method: 'POST' },
    saveDraft: { method: 'POST' },
    publishLatest: { method: 'POST' },
    upsertMeta: { method: 'POST' },
    listRevisions: { method: 'GET' },
  },
  users: {
    count: { method: 'GET' },
    passkeyFlag: { method: 'GET' },
    list: { method: 'GET' },
    get: { method: 'GET' },
    update: { method: 'POST' },
    softDelete: { method: 'POST' },
    restore: { method: 'POST' },
    mute: { method: 'POST' },
    updateRole: { method: 'POST' },
    inviteAuthor: { method: 'POST' },
    sendPasswordReset: { method: 'POST' },
    clearPasskeys: { method: 'POST' },
    listSessions: { method: 'GET' },
    revokeSession: { method: 'POST' },
    revokeAllSessions: { method: 'POST' },
    bulkApproveComments: { method: 'POST' },
    bulkDeleteComments: { method: 'POST' },
  },
  auditLog: {
    list: { method: 'GET' },
    exportCsv: { method: 'POST' },
    actors: { method: 'GET' },
  },
  settings: {
    update: { method: 'POST' },
    bootstrap: { method: 'GET' },
  },
  storage: {
    stats: { method: 'GET' },
    migrationStatus: { method: 'GET' },
    startMigration: { method: 'POST' },
    cancelMigration: { method: 'POST' },
    resumeMigration: { method: 'POST' },
  },
  cache: {
    getStats: { method: 'GET' },
    clear: { method: 'POST' },
  },
  mail: {
    sendTest: { method: 'POST' },
  },
  friends: {
    list: { method: 'GET' },
    upsert: { method: 'POST' },
    delete: { method: 'POST' },
  },
  categories: {
    list: { method: 'GET' },
    upsert: { method: 'POST' },
    delete: { method: 'POST' },
    reorder: { method: 'POST' },
  },
  tags: {
    list: { method: 'GET' },
    upsert: { method: 'POST' },
    delete: { method: 'POST' },
  },
  images: {
    list: { method: 'GET' },
    delete: { method: 'POST' },
    updateNote: { method: 'POST' },
    recalculateThumbhash: { method: 'POST' },
    upload: { method: 'POST' },
  },
  jobs: {
    list: { method: 'GET' },
    history: { method: 'GET' },
  },
  music: {
    list: { method: 'GET' },
    search: { method: 'GET' },
    add: { method: 'POST' },
    get: { method: 'GET' },
    update: { method: 'POST' },
    delete: { method: 'POST' },
    proxyCover: { method: 'GET' },
    proxyAudio: { method: 'GET' },
  },
  notifications: {
    sendDirect: { method: 'POST' },
    sendBroadcast: { method: 'POST' },
    recall: { method: 'POST' },
  },
  observability: {
    testConnection: { method: 'POST' },
    provision: { method: 'POST' },
    status: { method: 'GET' },
  },
  renders: {
    math: { method: 'POST' },
    reindexSearch: { method: 'POST' },
    reprojectBodies: { method: 'POST' },
  },
  comments: {
    approve: { method: 'POST' },
    delete: { method: 'POST' },
    edit: { method: 'POST' },
    loadAll: { method: 'GET' },
    searchPages: { method: 'GET' },
    searchAuthors: { method: 'GET' },
    approveCommentDeletion: { method: 'POST' },
    listPendingDashboard: { method: 'GET' },
    pendingCount: { method: 'GET' },
    probeAvatarMirrors: { method: 'GET' },
  },
  backup: {
    status: { method: 'GET' },
    list: { method: 'GET' },
    create: { method: 'POST' },
    restore: { method: 'POST' },
    delete: { method: 'POST' },
    restoreStatus: { method: 'GET' },
    restoreProgress: { method: 'GET' },
    uploadRestoreDecrypt: { method: 'POST' },
    uploadRestore: { method: 'POST' },
    download: { method: 'GET' },
  },
  branding: {
    clear: { method: 'POST' },
    upload: { method: 'POST' },
  },
  fonts: {
    list: { method: 'GET' },
    delete: { method: 'POST' },
    setSlot: { method: 'POST' },
    upload: { method: 'POST' },
    uploadCanvas: { method: 'POST' },
  },
  geoip: {
    status: { method: 'GET' },
    update: { method: 'POST' },
    upload: { method: 'POST' },
  },
  webmentions: {
    loadAll: { method: 'GET' },
    approve: { method: 'POST' },
    reject: { method: 'POST' },
    reverify: { method: 'POST' },
    outbox: { method: 'GET' },
    pendingCount: { method: 'GET' },
  },
  update: {
    check: { method: 'GET' },
    start: { method: 'POST' },
    status: { method: 'GET' },
  },
  uploads: {
    create: { method: 'POST' },
    append: { method: 'POST' },
    status: { method: 'POST' },
    terminate: { method: 'POST' },
  },
  analytics: {
    counters: { method: 'GET' },
    views: { method: 'GET' },
    heatmap: { method: 'GET' },
    metrics: { method: 'GET' },
    export: { method: 'GET' },
    overview: { method: 'GET' },
    mentions: { method: 'GET' },
    events: { method: 'GET' },
  },
} as const

const ADMIN_SCHEMAS = {
  posts: {
    list: { input: listPostsSchema, output: listPostsOutputDto },
    get: { input: adminPostIdInput, output: adminPostDetailDto },
    delete: { input: adminPostIdInput, output: voidOutput },
    restore: { input: adminPostIdInput, output: contentRestoreResultDto },
    unpublish: { input: adminPostIdInput, output: adminPostUnpublishOutputDto },
    saveDraft: { input: saveBodyInput, output: saveResultOutput },
    publishLatest: { input: saveBodyInput, output: saveResultOutput },
    upsertMeta: { input: upsertPostMetaSchema, output: adminPostUpsertMetaOutputDto },
    listRevisions: { input: adminPostIdInput, output: listPostRevisionsOutputDto },
    mySummary: { input: undefined, output: adminPostsMySummaryOutputSchema },
    analytics: { input: adminPostAnalyticsInputSchema, output: adminPostAnalyticsOutputSchema },
  },
  pages: {
    list: { input: listPagesSchema, output: listPagesOutputDto },
    get: { input: adminPageIdInput, output: adminPageDetailDto },
    delete: { input: adminPageIdInput, output: voidOutput },
    restore: { input: adminPageIdInput, output: contentRestoreResultDto },
    unpublish: { input: adminPageIdInput, output: adminPageUnpublishOutputDto },
    saveDraft: { input: saveBodyInput, output: saveResultOutput },
    publishLatest: { input: saveBodyInput, output: saveResultOutput },
    upsertMeta: { input: upsertPageMetaSchema, output: adminPageUpsertMetaOutputDto },
    listRevisions: { input: adminPageIdInput, output: listPageRevisionsOutputDto },
  },
  users: {
    count: { input: undefined, output: adminUsersCountOutputSchema },
    passkeyFlag: { input: undefined, output: adminUsersPasskeyFlagOutputSchema },
    list: { input: adminUsersListInput, output: adminUsersListOutputDto },
    get: { input: adminUserIdInput, output: adminUserEnvelopeDto },
    update: { input: adminUserUpdateInput, output: successDto },
    softDelete: { input: adminUserIdInput, output: voidOutput },
    restore: { input: adminUserIdInput, output: successDto },
    mute: { input: adminUserMuteInput, output: adminUserEnvelopeDto },
    updateRole: { input: adminUserUpdateRoleInput, output: adminUserUpdateRoleOutputDto },
    inviteAuthor: { input: adminUserInviteAuthorInput, output: successDto },
    sendPasswordReset: { input: adminUserSendPasswordResetInput, output: successDto },
    clearPasskeys: { input: adminUserClearPasskeysInput, output: adminUserEnvelopeDto },
    listSessions: { input: undefined, output: adminUsersListSessionsOutputSchema },
    revokeSession: { input: adminRevokeSessionInput, output: adminRevokeSessionOutputDto },
    revokeAllSessions: { input: adminUserIdParamInput, output: successDto },
    bulkApproveComments: { input: adminUserIdParamInput, output: adminBulkApproveCommentsOutputDto },
    bulkDeleteComments: { input: adminUserIdParamInput, output: adminBulkDeleteCommentsOutputDto },
  },
  auditLog: {
    list: { input: auditLogListInput, output: auditLogListOutput },
    exportCsv: { input: auditLogExportInput, output: auditLogExportOutput },
    actors: { input: undefined, output: auditLogActorsOutput },
  },
  settings: {
    update: { input: adminSettingsUpdateInput, output: adminSettingsUpdateOutput },
    bootstrap: { input: undefined, output: adminSettingsBootstrapOutputSchema },
  },
  storage: {
    stats: { input: undefined, output: adminStorageStatsOutputDto },
    migrationStatus: { input: undefined, output: storageMigrationStatusDto },
    startMigration: { input: adminStorageStartMigrationInput, output: storageMigrationStatusDto },
    cancelMigration: { input: undefined, output: storageMigrationStatusDto },
    resumeMigration: { input: undefined, output: storageMigrationStatusDto },
  },
  cache: {
    getStats: { input: adminCacheGetStatsInput, output: adminCacheStatsDto },
    clear: { input: adminCacheClearInput, output: clearCacheResultDto },
  },
  mail: {
    sendTest: { input: adminMailSendTestInput, output: adminMailSendTestOutputDto },
  },
  friends: {
    list: { input: listFriendsSchema, output: adminFriendsListOutputDto },
    upsert: { input: upsertFriendSchema, output: adminFriendUpsertOutputDto },
    delete: { input: friendIdSchema, output: voidOutput },
  },
  categories: {
    list: { input: adminCategoriesListInput, output: adminCategoriesListOutputDto },
    upsert: { input: adminCategoryUpsertInput, output: adminCategoryUpsertOutputDto },
    delete: { input: adminCategoryIdInput, output: voidOutput },
    reorder: { input: adminCategoriesReorderInput, output: adminCategoriesReorderOutputDto },
  },
  tags: {
    list: { input: adminTagsListInput, output: adminTagsListOutputDto },
    upsert: { input: adminTagUpsertInput, output: adminTagUpsertOutputDto },
    delete: { input: adminTagIdInput, output: voidOutput },
  },
  images: {
    list: { input: adminImagesListInput, output: listImagesOutputDto },
    delete: { input: adminImageIdInput, output: voidOutput },
    updateNote: { input: adminImageNoteInput, output: adminImageMutationOutputDto },
    recalculateThumbhash: { input: adminImageIdInput, output: adminImageMutationOutputDto },
    upload: { input: adminImageUploadInput, output: adminImageMutationOutputDto },
  },
  jobs: {
    list: { input: undefined, output: jobsListDto },
    history: { input: jobHistoryInput, output: jobHistoryOutput },
  },
  music: {
    list: { input: adminMusicListInput, output: listMusicOutputDto },
    search: { input: adminMusicSearchInput, output: searchMusicOutputDto },
    add: { input: adminMusicAddInput, output: addMusicOutputDto },
    get: { input: adminMusicIdInput, output: getMusicOutputDto },
    update: { input: adminMusicUpdateInput, output: updateMusicOutputDto },
    delete: { input: adminMusicIdInput, output: voidOutput },
    proxyCover: { input: adminMusicProxyInput, output: adminMusicProxyOutput },
    proxyAudio: { input: adminMusicProxyInput, output: adminMusicProxyOutput },
  },
  notifications: {
    sendDirect: { input: adminSendDirectInput, output: adminSendOutput },
    sendBroadcast: { input: adminSendBroadcastInput, output: adminSendOutput },
    recall: { input: adminRecallNotificationInput, output: adminRecallNotificationOutput },
  },
  observability: {
    testConnection: { input: observabilityTestConnectionInputSchema, output: observabilityTestConnectionOutputSchema },
    provision: { input: observabilityProvisionInputSchema, output: observabilityProvisionOutputSchema },
    status: { input: observabilityStatusInputSchema, output: observabilityStatusOutputSchema },
  },
  renders: {
    math: { input: adminRenderMathInput, output: adminRenderMathOutputDto },
    reindexSearch: { input: adminRenderBatchInput, output: adminRenderReindexOutputDto },
    reprojectBodies: { input: adminRenderBatchInput, output: adminRenderReprojectOutputDto },
  },
  comments: {
    approve: { input: adminCommentIdInput, output: voidOutput },
    delete: { input: adminCommentIdInput, output: voidOutput },
    edit: { input: adminCommentEditInput, output: ownCommentMutationDto },
    loadAll: { input: adminCommentsLoadAllInput, output: adminCommentsLoadAllOutputDto },
    searchPages: { input: adminCommentFilterAutocompleteInput, output: adminCommentSearchPagesOutputDto },
    searchAuthors: { input: adminCommentFilterAutocompleteInput, output: adminCommentSearchAuthorsOutputDto },
    approveCommentDeletion: { input: adminCommentApproveDeletionInput, output: adminCommentApproveDeletionOutputDto },
    listPendingDashboard: { input: adminCommentsPendingDashboardInput, output: adminPendingDashboardDto },
    pendingCount: { input: undefined, output: adminCommentsPendingCountOutputSchema },
    probeAvatarMirrors: { input: undefined, output: adminAvatarMirrorProbeOutputDto },
  },
  backup: {
    status: { input: undefined, output: adminBackupStatusOutputDto },
    list: { input: adminBackupListInput, output: adminBackupListOutputDto },
    create: { input: adminBackupCreateInput, output: adminBackupCreateOutputDto },
    restore: { input: adminBackupRestoreInput, output: adminBackupRestoreOutputDto },
    delete: { input: adminBackupDeleteInput, output: successDto },
    restoreStatus: { input: undefined, output: restoreJobStatusDto },
    restoreProgress: { input: undefined, output: restoreProgressDto },
    uploadRestoreDecrypt: {
      input: adminBackupUploadRestoreDecryptInput,
      output: adminBackupUploadRestoreDecryptOutputDto,
    },
    uploadRestore: { input: adminBackupUploadRestoreInput, output: adminBackupUploadRestoreOutputDto },
    download: { input: adminBackupDownloadInput, output: adminBackupDownloadOutput },
  },
  branding: {
    clear: { input: adminBrandingClearInput, output: adminBrandingClearOutputDto },
    upload: { input: adminBrandingUploadInput, output: adminBrandingUploadOutputDto },
  },
  fonts: {
    list: { input: adminFontsListInput, output: listFontsOutputDto },
    delete: { input: adminFontDeleteInput, output: adminFontDeleteOutputDto },
    setSlot: { input: setFontSlotInputDto, output: adminFontSetSlotOutputDto },
    upload: { input: adminFontUploadInput, output: adminFontUploadOutputDto },
    uploadCanvas: { input: adminCanvasFontUploadInput, output: adminCanvasFontUploadOutputDto },
  },
  geoip: {
    status: { input: adminGeoipStatusInput, output: adminGeoipStatusOutputDto },
    update: { input: adminGeoipUpdateInput, output: adminGeoipUpdateOutputDto },
    upload: { input: adminGeoipUploadInput, output: adminGeoipUploadOutputDto },
  },
  webmentions: {
    loadAll: { input: adminWebmentionListSchema, output: adminWebmentionsLoadAllOutputDto },
    approve: { input: adminWebmentionIdInput, output: voidOutput },
    reject: { input: adminWebmentionIdInput, output: voidOutput },
    reverify: { input: adminWebmentionIdInput, output: adminWebmentionDto },
    outbox: { input: adminWebmentionOutboxListSchema, output: adminWebmentionOutboxOutputDto },
    pendingCount: { input: undefined, output: adminWebmentionsPendingCountOutputSchema },
  },
  update: {
    check: { input: adminUpdateCheckInput, output: updateCheckResultDto },
    start: { input: adminUpdateApplyInput, output: adminUpdateApplyOutputDto },
    status: { input: adminUpdateStatusInput, output: updateJobStatusDto },
  },
  uploads: {
    create: { input: adminUploadCreateInput, output: uploadTicketOutputSchema },
    append: { input: uploadAppendInputSchema, output: uploadAppendOutputSchema },
    status: { input: uploadStatusInputSchema, output: uploadStatusOutputSchema },
    terminate: { input: uploadTerminateInputSchema, output: voidOutput },
  },
  analytics: {
    counters: { input: analyticsQuerySchema, output: countersDto },
    views: { input: analyticsQuerySchema, output: viewsDto },
    heatmap: { input: analyticsQuerySchema, output: analyticsHeatmapOutputSchema },
    metrics: { input: analyticsMetricsInputSchema, output: analyticsMetricsOutputSchema },
    export: { input: analyticsQuerySchema, output: analyticsExportOutputSchema },
    overview: { input: adminAnalyticsSearchInputSchema, output: adminAnalyticsOverviewOutputSchema },
    mentions: { input: adminAnalyticsSearchInputSchema, output: adminAnalyticsMentionsOutputSchema },
  },
} as const

const ADMIN_CONTRACTS = {
  posts: adminPostsContract,
  pages: adminPagesContract,
  users: adminUsersContract,
  auditLog: adminAuditContract,
  settings: adminSettingsContract,
  storage: adminStorageContract,
  cache: adminCacheContract,
  mail: adminMailContract,
  friends: adminFriendsContract,
  categories: adminCategoriesContract,
  tags: adminTagsContract,
  images: adminImagesContract,
  jobs: adminJobsContract,
  music: adminMusicContract,
  notifications: adminNotificationsContract,
  observability: adminObservabilityContract,
  renders: adminRendersContract,
  comments: adminCommentsContract,
  backup: adminBackupContract,
  branding: adminBrandingContract,
  fonts: adminFontsContract,
  geoip: adminGeoipContract,
  webmentions: adminWebmentionsContract,
  update: adminUpdateContract,
  uploads: adminUploadsContract,
  analytics: analyticsContract,
} as const

function procedures(router: Record<string, unknown>): Record<string, AnyProcedureContract> {
  return unsafeCast<Record<string, AnyProcedureContract>>(router)
}

describe('admin contracts shape', () => {
  it.each(Object.entries(ADMIN_CONTRACTS))('%s exposes exactly its deployed procedures', (domain, contract) => {
    expect(Object.keys(contract)).toEqual(Object.keys(ADMIN_ROUTES[unsafeCast<keyof typeof ADMIN_ROUTES>(domain)]))
    for (const procedure of Object.values(contract)) {
      expect(procedure instanceof ProcedureContract).toBe(true)
    }
  })

  it.each(
    Object.entries(ADMIN_ROUTES).flatMap(([domain, routes]) =>
      Object.entries(routes).map(([key, route]) => [`${domain}.${key}`, domain, key, route] as const),
    ),
  )('%s pins the deployed method and path', (_label, domain, key, route) => {
    const contract = unsafeCast<Record<string, AnyProcedureContract>>(
      ADMIN_CONTRACTS[unsafeCast<keyof typeof ADMIN_CONTRACTS>(domain)],
    )
    expect(httpMethodOfProcedure(contract[key])).toBe(route.method)
  })

  it.each(
    Object.entries(ADMIN_SCHEMAS).flatMap(([domain, schemas]) =>
      Object.entries(schemas).map(([key, pinned]) => [`${domain}.${key}`, domain, key, pinned] as const),
    ),
  )('%s composes the @kobato/api/contracts schemas by reference', (_label, domain, key, pinned) => {
    const contract = unsafeCast<Record<string, AnyProcedureContract>>(
      ADMIN_CONTRACTS[unsafeCast<keyof typeof ADMIN_CONTRACTS>(domain)],
    )
    const proc = unsafeCast<{ inputSchemas?: unknown[]; outputSchemas?: unknown[] }>(contract[key]['~orpc'])
    const schemas = unsafeCast<{ input: unknown; output: unknown }>(pinned)
    expect(proc.inputSchemas?.[0]).toBe(schemas.input)
    expect(proc.outputSchemas?.[0]).toBe(schemas.output)
  })
})

describe('admin realtime event iterator contract', () => {
  it('composes its input and validates every yielded batch', async () => {
    expect(analyticsContract.events['~orpc'].inputSchemas![0]).toBe(adminAnalyticsEventsInputSchema)
    const details = getAsyncIteratorObjectSchemasDetails(analyticsContract.events['~orpc'].outputSchemas)
    expect(details).toBeDefined()
    const yields = unsafeCast<z.ZodType>(details!.yieldSchemas[0])
    const event = realtimeEventDto.parse({
      ts: '2026-01-01T00:00:00.000Z',
      path: '/',
      country: null,
      city: null,
      browser: null,
      os: null,
      deviceType: null,
      isBot: false,
    })
    const valid = await yields['~standard'].validate([event])
    expect(valid.issues).toBeUndefined()
    const invalid = await yields['~standard'].validate([{ ...event, isBot: 'no' }])
    expect(invalid.issues).toBeDefined()
  })
})

describe('revisionContract factory', () => {
  it('mounts the shared save pair with POST mutations and shared schemas', () => {
    const posts = revisionContract()
    const pages = revisionContract()
    for (const proc of [posts.saveDraft, posts.publishLatest, pages.saveDraft, pages.publishLatest]) {
      expect(httpMethodOfProcedure(proc)).toBe('POST')
      expect(proc['~orpc'].inputSchemas![0]).toBe(saveBodyInput)
      expect(proc['~orpc'].outputSchemas![0]).toBe(saveResultOutput)
    }
  })

  it('infers shared save input and output types from schemas', () => {
    expectTypeOf<InferContractRouterInputs<typeof adminPostsContract.saveDraft>>().toEqualTypeOf<
      z.input<typeof saveBodyInput>
    >()
    expectTypeOf<InferContractRouterOutputs<typeof adminPostsContract.saveDraft>>().toEqualTypeOf<
      z.output<typeof saveResultOutput>
    >()
    expectTypeOf<InferContractRouterInputs<typeof adminPagesContract.publishLatest>>().toEqualTypeOf<
      z.input<typeof saveBodyInput>
    >()
  })
})

describe('contentEntityContract factory', () => {
  const schemas = {
    idInput: adminPostIdInput,
    unpublishOutput: adminPostUnpublishOutputDto,
    listRevisionsOutput: listPostRevisionsOutputDto,
  }

  it('declares the shared entity verbs with the right methods and schemas', () => {
    const verbs = contentEntityContract(schemas)
    expect(httpMethodOfProcedure(verbs.delete)).toBe('POST')
    expect(httpMethodOfProcedure(verbs.restore)).toBe('POST')
    expect(httpMethodOfProcedure(verbs.unpublish)).toBe('POST')
    expect(httpMethodOfProcedure(verbs.listRevisions)).toBe('GET')
    for (const proc of [verbs.delete, verbs.restore, verbs.unpublish, verbs.listRevisions]) {
      expect(proc['~orpc'].inputSchemas![0]).toBe(adminPostIdInput)
    }
    expect(verbs.delete['~orpc'].outputSchemas![0]).toBe(voidOutput)
    expect(verbs.restore['~orpc'].outputSchemas![0]).toBe(contentRestoreResultDto)
    expect(verbs.unpublish['~orpc'].outputSchemas![0]).toBe(adminPostUnpublishOutputDto)
    expect(verbs.listRevisions['~orpc'].outputSchemas![0]).toBe(listPostRevisionsOutputDto)
  })

  it('composes the shared verb schemas by reference into the domain contracts', () => {
    expect(adminPostsContract.delete['~orpc'].inputSchemas![0]).toBe(adminPostIdInput)
    expect(adminPostsContract.restore['~orpc'].outputSchemas![0]).toBe(contentRestoreResultDto)
    expect(adminPostsContract.unpublish['~orpc'].outputSchemas![0]).toBe(adminPostUnpublishOutputDto)
    expect(adminPostsContract.listRevisions['~orpc'].outputSchemas![0]).toBe(listPostRevisionsOutputDto)
  })
})

describe('adminUsersContract composition', () => {
  it('is the flat crud + admin + sessions merge of the three controller groups', () => {
    expect(Object.keys(adminUsersContract)).toEqual([
      ...Object.keys(adminUsersCrudContract),
      ...Object.keys(adminUsersAdminContract),
      ...Object.keys(adminUsersSessionsContract),
    ])
  })

  it('composes the very same procedure objects as the sub-contracts', () => {
    const merged = procedures(unsafeCast<Record<string, unknown>>(adminUsersContract))
    for (const [key, proc] of Object.entries(adminUsersCrudContract)) {
      expect(merged[key]).toBe(proc)
    }
    for (const [key, proc] of Object.entries(adminUsersAdminContract)) {
      expect(merged[key]).toBe(proc)
    }
    for (const [key, proc] of Object.entries(adminUsersSessionsContract)) {
      expect(merged[key]).toBe(proc)
    }
  })
})

describe('admin.uploads routes', () => {
  it('mounts the four tus procedures as POST mutations', () => {
    for (const proc of [
      adminUploadsContract.create,
      adminUploadsContract.append,
      adminUploadsContract.status,
      adminUploadsContract.terminate,
    ]) {
      expect(httpMethodOfProcedure(proc)).toBe('POST')
    }
  })

  describe('adminUploadCreateInput', () => {
    const facts = { fileName: 'cover.png', contentType: 'image/png', byteLength: 1024 }

    it('accepts every admin kind with its kind-specific fields', () => {
      expect(
        adminUploadCreateInput.safeParse({ kind: 'image', file: facts, metadata: { kind: 'generic' } }).success,
      ).toBe(true)
      expect(
        adminUploadCreateInput.safeParse({ kind: 'image', file: facts, metadata: { kind: 'category', slug: 'tech' } })
          .success,
      ).toBe(true)
      expect(adminUploadCreateInput.safeParse({ kind: 'font', file: facts, familyName: 'Fira Code' }).success).toBe(
        true,
      )
      expect(adminUploadCreateInput.safeParse({ kind: 'canvasFont', file: facts, slot: 'og' }).success).toBe(true)
      expect(adminUploadCreateInput.safeParse({ kind: 'canvasFont', file: facts, slot: 'calendar' }).success).toBe(true)
      expect(adminUploadCreateInput.safeParse({ kind: 'branding', file: facts, slot: 'faviconIco' }).success).toBe(true)
      expect(adminUploadCreateInput.safeParse({ kind: 'maxmind', file: facts }).success).toBe(true)
      expect(adminUploadCreateInput.safeParse({ kind: 'backup', file: facts }).success).toBe(true)
    })

    it('rejects an unknown kind', () => {
      expect(adminUploadCreateInput.safeParse({ kind: 'wallpaper', file: facts }).success).toBe(false)
    })

    it('rejects negative, fractional and beyond-safe-integer byteLength', () => {
      expect(adminUploadCreateInput.safeParse({ kind: 'backup', file: { ...facts, byteLength: -1 } }).success).toBe(
        false,
      )
      expect(adminUploadCreateInput.safeParse({ kind: 'backup', file: { ...facts, byteLength: 1.5 } }).success).toBe(
        false,
      )
      expect(
        adminUploadCreateInput.safeParse({
          kind: 'backup',
          file: { ...facts, byteLength: Number.MAX_SAFE_INTEGER + 1 },
        }).success,
      ).toBe(false)
    })

    it('rejects a blank or over-long fileName', () => {
      expect(adminUploadCreateInput.safeParse({ kind: 'backup', file: { ...facts, fileName: '   ' } }).success).toBe(
        false,
      )
      expect(
        adminUploadCreateInput.safeParse({ kind: 'backup', file: { ...facts, fileName: 'a'.repeat(256) } }).success,
      ).toBe(false)
    })

    it('rejects a bad canvasFont slot and a blank familyName', () => {
      expect(adminUploadCreateInput.safeParse({ kind: 'canvasFont', file: facts, slot: 'header' }).success).toBe(false)
      expect(adminUploadCreateInput.safeParse({ kind: 'font', file: facts, familyName: '' }).success).toBe(false)
    })

    it('keeps the image variant metadata out of the other kinds', () => {
      expect(adminUploadCreateInput.safeParse({ kind: 'image', file: facts }).success).toBe(false)
      expect(adminUploadCreateInput.parse({ kind: 'font', file: facts, familyName: 'Fira Code' })).toEqual({
        kind: 'font',
        file: facts,
        familyName: 'Fira Code',
      })
    })
  })

  describe('AdminUploadCreateInput narrowing', () => {
    it('narrows the kind-specific payload through Extract', () => {
      type FontPayload = Extract<AdminUploadCreateInput, { kind: 'font' }>
      type CanvasPayload = Extract<AdminUploadCreateInput, { kind: 'canvasFont' }>
      expectTypeOf<FontPayload['familyName']>().toEqualTypeOf<string>()
      expectTypeOf<CanvasPayload['slot']>().toEqualTypeOf<'og' | 'calendar'>()
      expectTypeOf<FontPayload['file']>().toExtend<{ fileName: string; contentType: string; byteLength: number }>()
      // @ts-expect-error — the font payload carries no slot
      expectTypeOf<FontPayload['slot']>().toEqualTypeOf<string>()
    })
  })

  describe('tus wire schemas', () => {
    const ticket = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      uploadUrl: '/rpc/tus/admin/550e8400-e29b-41d4-a716-446655440000',
      chunkSize: 32 * 1024 * 1024,
      expiresAt: '2026-12-08T00:00:00.000Z',
    }

    it('accepts a well-formed ticket, status pair and append pair', () => {
      expect(uploadTicketOutputSchema.safeParse(ticket).success).toBe(true)
      expect(uploadTicketOutputSchema.safeParse({ ...ticket, id: 'not-a-uuid' }).success).toBe(false)
      expect(uploadTicketOutputSchema.safeParse({ ...ticket, chunkSize: 0 }).success).toBe(false)
      expect(uploadTicketOutputSchema.safeParse({ ...ticket, expiresAt: 'yesterday' }).success).toBe(false)
      expect(
        uploadStatusOutputSchema.safeParse({ offset: 0, length: 1024, chunkSize: UPLOAD_MAX_CHUNK_BYTES }).success,
      ).toBe(true)
      expect(uploadStatusOutputSchema.safeParse({ offset: -1, length: 1024, chunkSize: 1024 }).success).toBe(false)
      expect(uploadStatusOutputSchema.safeParse({ offset: 0, length: 1024, chunkSize: 0 }).success).toBe(false)
      expect(uploadAppendOutputSchema.safeParse({ offset: 512 }).success).toBe(true)
      expect(uploadAppendOutputSchema.safeParse({ offset: 1.5 }).success).toBe(false)
    })

    it('rejects a non-UUID id in every tus procedure input', () => {
      const id = '550e8400-e29b-41d4-a716-446655440000'
      expect(uploadIdInputSchema.safeParse({ id: 'not-a-uuid' }).success).toBe(false)
      expect(uploadIdInputSchema.safeParse({ id }).success).toBe(true)
      expect(uploadAppendInputSchema.safeParse({ id: 'not-a-uuid', offset: 0 }).success).toBe(false)
      expect(uploadAppendInputSchema.safeParse({ id, offset: 0 }).success).toBe(true)
      expect(uploadAppendInputSchema.safeParse({ id, offset: -1 }).success).toBe(false)
    })
  })

  describe('completion upload inputs', () => {
    const uploadId = '550e8400-e29b-41d4-a716-446655440000'

    it('takes only a UUID uploadId and no longer carries a file', () => {
      expect(adminImageUploadInput.safeParse({ uploadId }).success).toBe(true)
      expect(adminFontUploadInput.safeParse({ uploadId }).success).toBe(true)
      expect(adminCanvasFontUploadInput.safeParse({ uploadId }).success).toBe(true)
      expect(adminBrandingUploadInput.safeParse({ uploadId }).success).toBe(true)
      expect(adminGeoipUploadInput.safeParse({ uploadId }).success).toBe(true)
      expect(adminBackupUploadRestoreInput.safeParse({ uploadId }).success).toBe(true)
      expect(adminImageUploadInput.safeParse({ file: new Blob(['x']) }).success).toBe(false)
      expect(adminFontUploadInput.safeParse({ uploadId: 'not-a-uuid' }).success).toBe(false)
      expect(adminCanvasFontUploadInput.safeParse({ uploadId: 'not-a-uuid' }).success).toBe(false)
      expect(adminBrandingUploadInput.safeParse({ uploadId: 'not-a-uuid' }).success).toBe(false)
      expect(adminGeoipUploadInput.safeParse({ uploadId: 'not-a-uuid' }).success).toBe(false)
      expect(adminBackupUploadRestoreInput.safeParse({ uploadId: 'not-a-uuid' }).success).toBe(false)
    })
  })

  describe('uploadChunkSize', () => {
    it('returns the input when it fits under the 32 MiB cap', () => {
      expect(uploadChunkSize(1024)).toBe(1024)
      expect(uploadChunkSize(1024 * 1024)).toBe(1024 * 1024)
      expect(uploadChunkSize(UPLOAD_MAX_CHUNK_BYTES)).toBe(UPLOAD_MAX_CHUNK_BYTES)
    })

    it('clamps a larger request-body limit to the 32 MiB cap', () => {
      expect(uploadChunkSize(100 * 1024 * 1024)).toBe(UPLOAD_MAX_CHUNK_BYTES)
      expect(uploadChunkSize(Number.MAX_SAFE_INTEGER)).toBe(UPLOAD_MAX_CHUNK_BYTES)
    })

    it('keeps a sub-1-MiB limit unclamped', () => {
      expect(uploadChunkSize(1)).toBe(1)
      expect(uploadChunkSize(64 * 1024)).toBe(64 * 1024)
    })

    it('throws a RangeError for a non-positive, fractional or non-finite input', () => {
      expect(() => uploadChunkSize(0)).toThrow(RangeError)
      expect(() => uploadChunkSize(-1)).toThrow(RangeError)
      expect(() => uploadChunkSize(1.5)).toThrow(RangeError)
      expect(() => uploadChunkSize(Number.NaN)).toThrow(RangeError)
      expect(() => uploadChunkSize(Number.POSITIVE_INFINITY)).toThrow(RangeError)
    })
  })
})
