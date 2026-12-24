import { type RouteConfig, index, layout, route } from '@react-router/dev/routes'

export default [
  layout('routes/layout.tsx', [
    index('routes/home.tsx'),
    route('page/:num', 'routes/home.tsx', { id: 'home-page' }),
    route('archives', 'routes/archives.tsx'),
    route('categories', 'routes/categories.tsx'),
    route('cats/:slug', 'routes/category/list.tsx'),
    route('cats/:slug/page/:num', 'routes/category/list.tsx', { id: 'category-list-page' }),
    route('tags/:slug', 'routes/tag/list.tsx'),
    route('tags/:slug/page/:num', 'routes/tag/list.tsx', { id: 'tag-list-page' }),
    route('search/:keyword', 'routes/search/list.tsx'),
    route('search/:keyword/page/:num', 'routes/search/list.tsx', { id: 'search-list-page' }),
    route('posts/:slug', 'routes/post/detail.tsx'),
    route(':slug', 'routes/page/detail.tsx'),
    route('*', 'routes/not-found.tsx'),
  ]),
  route('robots.txt', 'routes/robots-txt.ts'),
  route('manifest.webmanifest', 'routes/manifest-webmanifest.ts'),
  route('tags', 'routes/tags.ts'),
  route('search', 'routes/search.ts'),
] satisfies RouteConfig
