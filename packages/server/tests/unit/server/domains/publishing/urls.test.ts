import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import {
  canonicalPostPath,
  entityCommentUrl,
  entityPermalink,
  searchRootPath,
  trimSiteSuffix,
} from '@kobato/server/domains/publishing/model'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { describe, expect, it } from 'vitest'

describe('server/domains/publishing/urls — canonicalPostPath', () => {
  it('returns the canonical /posts/<slug> when alias differs', () => {
    expect(canonicalPostPath('legacy-2014', 'hello-world')).toBe('/posts/hello-world')
  })

  it('returns undefined when alias === canonical (no redirect loop)', () => {
    expect(canonicalPostPath('hello-world', 'hello-world')).toBeUndefined()
  })

  it('returns undefined when requested slug is missing (router parsed nothing)', () => {
    expect(canonicalPostPath(undefined, 'hello-world')).toBeUndefined()
  })

  it('treats Chinese slug differences as redirect-worthy', () => {
    expect(canonicalPostPath('旧-标题', 'new-title')).toBe('/posts/new-title')
  })

  it('treats Chinese-character canonicals as identity (no double-encoding)', () => {
    expect(canonicalPostPath('foo', '你好-世界')).toBe('/posts/你好-世界')
  })

  it('treats empty-string slugs as different from canonical', () => {
    expect(canonicalPostPath('', 'hello-world')).toBe('/posts/hello-world')
  })
})

describe('server/domains/publishing/urls — searchRootPath', () => {
  it('encodes Chinese queries', () => {
    expect(searchRootPath('你好')).toBe(`/search/${encodeURIComponent('你好')}`)
  })

  it('encodes special characters that would otherwise break the URL', () => {
    expect(searchRootPath('a&b=c?d')).toBe('/search/a%26b%3Dc%3Fd')
  })

  it('preserves unreserved ASCII unchanged', () => {
    expect(searchRootPath('simple')).toBe('/search/simple')
  })

  it("encodes spaces as %20 (not '+', which is form-style not path-style)", () => {
    expect(searchRootPath('a b')).toBe('/search/a%20b')
  })
})

describe('server/domains/publishing/urls — entityPermalink', () => {
  it('prefixes posts with /posts/', () => {
    expect(entityPermalink('post', 'hello-world')).toBe('/posts/hello-world')
  })

  it('mounts pages at the root', () => {
    expect(entityPermalink('page', 'about')).toBe('/about')
  })

  it('keeps CJK slugs literal (router segments are already decoded)', () => {
    expect(entityPermalink('post', '你好-世界')).toBe('/posts/你好-世界')
  })
})

describe('server/domains/publishing/urls — entityCommentUrl', () => {
  const website = TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!.website

  it('joins the configured website with the permalink and a trailing slash', () => {
    expect(entityCommentUrl('post', 'hello-world')).toBe(`${website}/posts/hello-world/`)
  })

  it('joins page permalinks the same way', () => {
    expect(entityCommentUrl('page', 'about')).toBe(`${website}/about/`)
  })
})

describe('server/domains/publishing/urls — trimSiteSuffix', () => {
  const siteTitle = TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!.title

  it('strips the ` - <site title>` suffix', () => {
    expect(trimSiteSuffix(`Hello - ${siteTitle}`)).toBe('Hello')
  })

  it('strips the suffix built with a custom title separator', () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      siteIdentity: { ...TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!, titleSeparator: '｜' },
    })
    expect(trimSiteSuffix(`Hello ｜ ${siteTitle}`)).toBe('Hello')
    expect(trimSiteSuffix(`Hello - ${siteTitle}`)).toBe(`Hello - ${siteTitle}`)
  })

  it('leaves titles without the suffix untouched', () => {
    expect(trimSiteSuffix('Hello world')).toBe('Hello world')
  })

  it('maps null to the empty string', () => {
    expect(trimSiteSuffix(null)).toBe('')
  })
})
