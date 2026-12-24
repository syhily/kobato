import { accountAuthContract } from './rpc/account/auth'
import { commentsAuthedContract } from './rpc/account/comments'
import { passkeyContract } from './rpc/account/passkey'
import { accountSelfContract } from './rpc/account/self'
import { accountSetupContract } from './rpc/account/setup'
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
import { publicAnalyticsContract } from './rpc/public/analytics'
import { avatarContract } from './rpc/public/avatar'
import { brandingContract } from './rpc/public/branding'
import { commentsContract } from './rpc/public/comments'
import { contentContract } from './rpc/public/content'
import { feedsContract } from './rpc/public/feeds'
import { fontsContract } from './rpc/public/fonts'
import { friendsContract } from './rpc/public/friends'
import { githubContract } from './rpc/public/github'
import { imagesContract } from './rpc/public/images'
import { likesContract } from './rpc/public/likes'
import { musicContract } from './rpc/public/music'
import { newsletterContract } from './rpc/public/newsletter'
import { notificationsContract } from './rpc/public/notifications'
import { publicObservabilityContract } from './rpc/public/observability'
import { sitemapContract } from './rpc/public/sitemap'
import { storageContract } from './rpc/public/storage'
import { webmentionsContract } from './rpc/public/webmentions'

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
  notifications: notificationsContract,
  newsletter: newsletterContract,
  webmentions: webmentionsContract,
  avatar: avatarContract,
  github: githubContract,
  images: imagesContract,
  music: musicContract,
  branding: brandingContract,
  fonts: fontsContract,
  storage: storageContract,
  analytics: publicAnalyticsContract,
  observability: publicObservabilityContract,
  feeds: feedsContract,
  sitemap: sitemapContract,
}

export const accountContract = {
  ...accountSelfContract,
  auth: accountAuthContract,
  setup: accountSetupContract,
  comments: commentsAuthedContract,
  passkey: passkeyContract,
}

export const apiContract = {
  public: publicContract,
  account: accountContract,
  admin: adminContract,
}

export type ApiContract = typeof apiContract
