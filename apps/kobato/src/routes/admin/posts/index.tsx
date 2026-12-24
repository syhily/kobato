import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import type { RouteHandle } from '@/root'

import { PostsView } from '@/ui/posts/PostsView'

export const meta = titleMeta('meta.title.admin.posts')

export const handle: RouteHandle = { minRole: 'author' }

export default function WpAdminPostsRoute() {
  return <PostsView />
}
