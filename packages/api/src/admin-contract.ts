import { analyticsContract } from './rpc/admin/analytics'
import { adminAuditContract } from './rpc/admin/audit'
import { adminBackupContract } from './rpc/admin/backup'
import { adminBrandingContract } from './rpc/admin/branding'
import { adminCacheContract } from './rpc/admin/cache'
import { adminCategoriesContract } from './rpc/admin/categories'
import { adminCommentsContract } from './rpc/admin/comments'
import { adminFontsContract } from './rpc/admin/fonts'
import { adminFriendsContract } from './rpc/admin/friends'
import { adminGeoipContract } from './rpc/admin/geoip'
import { adminImagesContract } from './rpc/admin/images'
import { adminJobsContract } from './rpc/admin/jobs'
import { adminMailContract } from './rpc/admin/mail'
import { adminMusicContract } from './rpc/admin/music'
import { adminNotificationsContract } from './rpc/admin/notifications'
import { adminObservabilityContract } from './rpc/admin/observability'
import { adminPagesContract } from './rpc/admin/pages'
import { adminPostsContract } from './rpc/admin/posts'
import { adminRendersContract } from './rpc/admin/renders'
import { adminSettingsContract } from './rpc/admin/settings'
import { adminStorageContract } from './rpc/admin/storage'
import { adminTagsContract } from './rpc/admin/tags'
import { adminUpdateContract } from './rpc/admin/update'
import { adminUploadsContract } from './rpc/admin/uploads'
import { adminUsersContract } from './rpc/admin/users'
import { adminWebmentionsContract } from './rpc/admin/webmentions'

export const adminContract = {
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
  pages: adminPagesContract,
  posts: adminPostsContract,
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
}
