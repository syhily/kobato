import { accountAuthContract } from '@kobato/api/rpc/account/auth'
import { commentsAuthedContract } from '@kobato/api/rpc/account/comments'
import { accountNotificationsContract } from '@kobato/api/rpc/account/notifications'
import { passkeyContract } from '@kobato/api/rpc/account/passkey'
import { accountSelfContract } from '@kobato/api/rpc/account/self'
import { accountSetupContract } from '@kobato/api/rpc/account/setup'
import { analyticsContract } from '@kobato/api/rpc/admin/analytics'
import { adminAuditContract } from '@kobato/api/rpc/admin/audit'
import { adminBackupContract } from '@kobato/api/rpc/admin/backup'
import { adminBrandingContract } from '@kobato/api/rpc/admin/branding'
import { adminCacheContract } from '@kobato/api/rpc/admin/cache'
import { adminCategoriesContract } from '@kobato/api/rpc/admin/categories'
import { adminCommentsContract } from '@kobato/api/rpc/admin/comments'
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
import { adminSettingsContract } from '@kobato/api/rpc/admin/settings'
import { adminStorageContract } from '@kobato/api/rpc/admin/storage'
import { adminTagsContract } from '@kobato/api/rpc/admin/tags'
import { adminUpdateContract } from '@kobato/api/rpc/admin/update'
import { adminUploadsContract } from '@kobato/api/rpc/admin/uploads'
import { adminUsersContract } from '@kobato/api/rpc/admin/users'
import { adminWebmentionsContract } from '@kobato/api/rpc/admin/webmentions'
import { publicAnalyticsContract } from '@kobato/api/rpc/public/analytics'
import { avatarContract } from '@kobato/api/rpc/public/avatar'
import { commentsContract } from '@kobato/api/rpc/public/comments'
import { contentContract } from '@kobato/api/rpc/public/content'
import { friendsContract } from '@kobato/api/rpc/public/friends'
import { githubContract } from '@kobato/api/rpc/public/github'
import { imagesContract } from '@kobato/api/rpc/public/images'
import { likesContract } from '@kobato/api/rpc/public/likes'
import { musicContract } from '@kobato/api/rpc/public/music'
import { newsletterContract } from '@kobato/api/rpc/public/newsletter'
import { publicObservabilityContract } from '@kobato/api/rpc/public/observability'
import { webmentionsContract } from '@kobato/api/rpc/public/webmentions'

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

export const publicContract = {
  content: contentContract,
  comments: commentsContract,
  likes: likesContract,
  friends: friendsContract,
  newsletter: newsletterContract,
  webmentions: webmentionsContract,
  avatar: avatarContract,
  github: githubContract,
  images: imagesContract,
  music: musicContract,
  analytics: publicAnalyticsContract,
  observability: publicObservabilityContract,
}

export const accountContract = {
  ...accountSelfContract,
  auth: accountAuthContract,
  setup: accountSetupContract,
  comments: commentsAuthedContract,
  notifications: accountNotificationsContract,
  passkey: passkeyContract,
}

export const apiContract = {
  public: publicContract,
  account: accountContract,
  admin: adminContract,
}

export type ApiContract = typeof apiContract
