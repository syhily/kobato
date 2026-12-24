import type { apiContract } from '@kobato/api/contract'

import type { ContractImplementation } from './contract-implementation'

import { accountRouter } from './controllers/account/account.controller'
import { authRouter } from './controllers/account/auth.controller'
import { commentsAuthedRouter } from './controllers/account/comments-authed.controller'
import { passkeyRouter } from './controllers/account/passkey.controller'
import { setupUploadsRouter } from './controllers/account/setup-uploads.controller'
import { setupRouter } from './controllers/account/setup.controller'
import { analyticsRouter } from './controllers/admin/analytics.controller'
import { auditLogRouter } from './controllers/admin/audit.controller'
import { adminBackupRouter } from './controllers/admin/backup.controller'
import { adminBrandingRouter } from './controllers/admin/branding.controller'
import { adminCacheRouter } from './controllers/admin/cache.controller'
import { adminCategoriesRouter } from './controllers/admin/categories.controller'
import { adminCommentsRouter } from './controllers/admin/comments.controller'
import { adminFontsRouter } from './controllers/admin/fonts.controller'
import { adminFriendsRouter } from './controllers/admin/friends.controller'
import { adminGeoipRouter } from './controllers/admin/geoip.controller'
import { adminImagesRouter } from './controllers/admin/images.controller'
import { adminJobsRouter } from './controllers/admin/jobs.controller'
import { adminMailRouter } from './controllers/admin/mail.controller'
import { adminMusicRouter } from './controllers/admin/music.controller'
import { adminNotificationsRouter } from './controllers/admin/notifications.controller'
import { adminObservabilityRouter } from './controllers/admin/observability.controller'
import { adminPagesRouter } from './controllers/admin/pages.controller'
import { adminPostsRouter } from './controllers/admin/posts.controller'
import { adminRendersRouter } from './controllers/admin/renders.controller'
import { adminSettingsRouter } from './controllers/admin/settings.controller'
import { adminStorageRouter } from './controllers/admin/storage.controller'
import { adminTagsRouter } from './controllers/admin/tags.controller'
import { adminUpdateRouter } from './controllers/admin/update.controller'
import { adminUploadsRouter } from './controllers/admin/uploads.controller'
import { adminUsersAdminRouter } from './controllers/admin/users-admin.controller'
import { adminUsersCrudRouter } from './controllers/admin/users-crud.controller'
import { adminUsersSessionsRouter } from './controllers/admin/users-sessions.controller'
import { adminWebmentionsRouter } from './controllers/admin/webmentions.controller'
import { publicAnalyticsRouter } from './controllers/public/analytics.controller'
import { avatarRouter } from './controllers/public/avatar.controller'
import { brandingRouter } from './controllers/public/branding.controller'
import { commentsOwnRouter } from './controllers/public/comments-own.controller'
import { commentsPublicRouter } from './controllers/public/comments-public.controller'
import { commentsTokenRouter } from './controllers/public/comments-token.controller'
import { contentBootstrap } from './controllers/public/content-bootstrap.controller'
import { contentCommentsByKey } from './controllers/public/content-comments.controller'
import { contentDetailRouter } from './controllers/public/content-detail.controller'
import { contentListingsRouter } from './controllers/public/content-listings.controller'
import { feedsRouter } from './controllers/public/feeds.controller'
import { fontsRouter } from './controllers/public/fonts.controller'
import { friendsRouter } from './controllers/public/friends.controller'
import { githubRouter } from './controllers/public/github.controller'
import { imageRouter } from './controllers/public/image.controller'
import { likesRouter } from './controllers/public/likes.controller'
import { musicRouter } from './controllers/public/music.controller'
import { newsletterRouter } from './controllers/public/newsletter.controller'
import { notificationsRouter } from './controllers/public/notifications.controller'
import { publicObservabilityRouter } from './controllers/public/observability.controller'
import { sitemapRouter } from './controllers/public/sitemap.controller'
import { storageRouter } from './controllers/public/storage.controller'
import { webmentionPublicRouter } from './controllers/public/webmention-public.controller'

export const apiRouter = {
  public: {
    content: {
      bootstrap: contentBootstrap,
      home: contentListingsRouter.home,
      posts: { list: contentListingsRouter.postsList, bySlug: contentDetailRouter.postBySlug },
      pages: { bySlug: contentDetailRouter.pageBySlug },
      comments: { byKey: contentCommentsByKey },
      search: contentListingsRouter.search,
      categories: { list: contentListingsRouter.categoriesList },
      archives: contentListingsRouter.archives,
    },
    comments: { ...commentsPublicRouter, ...commentsOwnRouter, ...commentsTokenRouter },
    likes: likesRouter,
    friends: friendsRouter,
    notifications: notificationsRouter,
    newsletter: newsletterRouter,
    webmentions: webmentionPublicRouter,
    avatar: avatarRouter,
    github: githubRouter,
    images: imageRouter,
    music: musicRouter,
    branding: brandingRouter,
    fonts: fontsRouter,
    storage: storageRouter,
    analytics: publicAnalyticsRouter,
    observability: publicObservabilityRouter,
    feeds: feedsRouter,
    sitemap: sitemapRouter,
  },
  account: {
    ...accountRouter,
    auth: authRouter,
    setup: { ...setupRouter, uploads: setupUploadsRouter },
    comments: commentsAuthedRouter,
    passkey: passkeyRouter,
  },
  admin: {
    users: { ...adminUsersCrudRouter, ...adminUsersAdminRouter, ...adminUsersSessionsRouter },
    auditLog: auditLogRouter,
    settings: adminSettingsRouter,
    storage: adminStorageRouter,
    cache: adminCacheRouter,
    mail: adminMailRouter,
    friends: adminFriendsRouter,
    categories: adminCategoriesRouter,
    tags: adminTagsRouter,
    images: adminImagesRouter,
    jobs: adminJobsRouter,
    music: adminMusicRouter,
    notifications: adminNotificationsRouter,
    observability: adminObservabilityRouter,
    pages: adminPagesRouter,
    posts: adminPostsRouter,
    renders: adminRendersRouter,
    comments: adminCommentsRouter,
    backup: adminBackupRouter,
    branding: adminBrandingRouter,
    fonts: adminFontsRouter,
    geoip: adminGeoipRouter,
    webmentions: adminWebmentionsRouter,
    update: adminUpdateRouter,
    analytics: analyticsRouter,
    uploads: adminUploadsRouter,
  },
} satisfies ContractImplementation<typeof apiContract>

export type ApiRouter = typeof apiRouter
