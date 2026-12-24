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
