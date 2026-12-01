import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'

import { joinUrl } from '@kobato/api/floor/utils/urls'
import { listSitemapPages } from '@kobato/server/domains/pages/services/public-query'
import { listSitemapPosts } from '@kobato/server/domains/posts/services/public-query'
import { requireSettingsSection } from '@kobato/server/floor/settings/snapshot'

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export async function buildSitemapXml(db: Database, settings: BlogSettingsBundle | null): Promise<string> {
  const [posts, pages] = await Promise.all([listSitemapPosts(db), listSitemapPages(db)])

  const website = requireSettingsSection('siteIdentity', settings).website
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    `  <url><loc>${escapeXml(website)}/</loc></url>`,
  ]
  for (const post of posts) {
    const date = post.firstPublishedAt ?? post.publishedAt
    lines.push(
      `  <url><loc>${escapeXml(joinUrl(website, `/posts/${post.slug}`))}</loc><lastmod>${date.toISOString()}</lastmod></url>`,
    )
  }
  for (const page of pages) {
    const date = page.firstPublishedAt ?? page.publishedAt
    lines.push(
      `  <url><loc>${escapeXml(joinUrl(website, `/${page.slug}`))}</loc><lastmod>${date.toISOString()}</lastmod></url>`,
    )
  }
  lines.push('</urlset>')

  return lines.join('\n')
}
