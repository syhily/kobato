import { lexicalEditorStateSchema, type LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import {
  computeBodyProjections,
  computeCommentContentProjection,
} from '@kobato/server/infra/lexical/lexical-projection'
import { requireBlogSettingsBundle } from '@kobato/server/infra/settings-holder'
import { lexicalBodyWith, lexicalHeading, lexicalImage, lexicalParagraph } from '@kobato/server/tests/utils/lexical'
import { describe, expect, it } from 'vitest'

function parse(state: unknown): LexicalEditorState {
  return lexicalEditorStateSchema.parse(state)
}

function textNode(text: string) {
  return { type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text }
}

const MUSIC_PLAYER = {
  type: 'music-player',
  version: 1,
  playerId: 'p1',
  name: 'Song',
  artist: 'Artist',
  cover: '/storage/music/cover.png',
  audioUrl: '/storage/music/song.mp3',
  lyric: 'la-la',
}
const TWO_COLUMN = { type: 'two-column', version: 1, left: '<p>左栏</p>', right: '<p>右栏</p>' }
const SOLUTION = { type: 'solution', version: 1, content: '<p>答案 <strong>42</strong></p>' }

const RICH_STATE = parse(
  lexicalBodyWith([
    lexicalHeading('h2', '你好 世界'),
    lexicalParagraph('Hello <world> & 你好'),
    { type: 'math', version: 1, tex: 'E=mc^2', mathml: '<math><mi>E</mi></math>', svg: '' },
    {
      type: 'paragraph',
      version: 1,
      direction: 'ltr',
      format: '',
      indent: 0,
      children: [
        textNode('inline '),
        { type: 'math-inline', version: 1, tex: 'x^2', mathml: '<math><mi>x</mi></math>', svg: '' },
      ],
    },
    {
      type: 'codeblock',
      version: 1,
      code: 'const a = 1 < 2',
      language: 'typescript',
      caption: '',
      highlightedHtml: '<span class="line">const a = 1</span>',
    },
    lexicalImage(),
    MUSIC_PLAYER,
    TWO_COLUMN,
    SOLUTION,
    lexicalParagraph('after cards'),
  ]),
)

const FOOTNOTE_STATE = parse(
  lexicalBodyWith([
    {
      type: 'paragraph',
      version: 1,
      direction: 'ltr',
      format: '',
      indent: 0,
      children: [textNode('text'), { ...textNode('1'), type: 'footnote-ref', targetKey: 'fn-1' }],
    },
    { type: 'footnotedefinition', version: 1, content: '<p>note body</p>', targetKey: 'fn-1', index: 1 },
  ]),
)

describe('infra/lexical/lexical-projection — full-fidelity HTML', () => {
  it('renders headings with ids, math/code artifacts, and images', async () => {
    const { bodyHtml } = await computeBodyProjections(RICH_STATE, requireBlogSettingsBundle())

    expect(bodyHtml).toContain('<h2 id="ni-hao-shi-jie">你好 世界</h2>')
    expect(bodyHtml).toContain('<p>Hello &lt;world&gt; &amp; 你好</p>')
    expect(bodyHtml).toContain('<div class="inkling-card inkling-math-card"><math><mi>E</mi></math></div>')
    expect(bodyHtml).toContain('<span class="inkling-math-inline"><math><mi>x</mi></math></span>')
    expect(bodyHtml).toContain('<span class="line">const a = 1</span>')
    expect(bodyHtml).toContain('<figure class="block max-w-full mx-auto w-fit">')
    expect(bodyHtml).toContain('<img src="/storage/posts/cover.png"')
    expect(bodyHtml).toContain('sizes="100vw"')
    expect(bodyHtml).toContain('<p>after cards</p>')
  })

  it('derives heading ids through the content-slug derivation — pinyin first, duplicates tracked', async () => {
    const { bodyHtml, bodyHtmlFeed } = await computeBodyProjections(
      parse(
        lexicalBodyWith([
          lexicalHeading('h2', '你好 世界'),
          lexicalHeading('h2', '你好 世界'),
          lexicalHeading('h3', 'Type-Safe APIs'),
        ]),
      ),
      requireBlogSettingsBundle(),
    )

    expect(bodyHtml).toContain('<h2 id="ni-hao-shi-jie">你好 世界</h2><h2 id="ni-hao-shi-jie-1">你好 世界</h2>')
    expect(bodyHtml).toContain('<h3 id="type-safe-apis">Type-Safe APIs</h3>')
    expect(bodyHtmlFeed).toContain('<h2 id="ni-hao-shi-jie">你好 世界</h2>')
  })

  it('renders the kobato image extras (thumbhash, layout, caption)', async () => {
    const state = parse(
      lexicalBodyWith([
        lexicalImage({
          thumbhash: 'th-abcd',
          storagePath: 'objects/abcdef.png',
          imageId: 'img_1',
          layout: 'left',
          caption: '题注 <strong>粗体</strong>',
        }),
      ]),
    )
    const { bodyHtml, bodyHtmlFeed } = await computeBodyProjections(state, requireBlogSettingsBundle())

    expect(bodyHtml).toContain('<figure class="block max-w-full mr-auto ml-0 w-fit" data-layout="left">')
    expect(bodyHtml).toContain('data-thumbhash="th-abcd"')
    expect(bodyHtml).not.toContain('objects/abcdef')
    expect(bodyHtml).not.toContain('img_1')
    expect(bodyHtml).toContain('<figcaption>题注 <strong>粗体</strong></figcaption>')
    expect(bodyHtmlFeed).toContain(
      '<figure><img src="https://example.com/storage/posts/cover.png" alt="cover" width="800" height="600"><figcaption>题注 粗体</figcaption></figure>',
    )
  })

  it('renders the R10 host cards as real HTML (no substitution)', async () => {
    const { bodyHtml } = await computeBodyProjections(RICH_STATE, requireBlogSettingsBundle())

    expect(bodyHtml).toContain('solution-begin')
    expect(bodyHtml).toContain('解：')
    expect(bodyHtml).toContain('<p>答案 <strong>42</strong></p>')
    expect(bodyHtml).toContain('solution-qed')
    expect(bodyHtml).toContain('data-pt-two-column=""')
    expect(bodyHtml).toContain('data-side="left"')
    expect(bodyHtml).toContain('<p>左栏</p>')
    expect(bodyHtml).toContain('<p>右栏</p>')
    expect(bodyHtml).toContain('class="aplayer"')
    expect(bodyHtml).toContain('data-id="p1"')
    expect(bodyHtml).toContain('data-name="Song"')
    expect(bodyHtml).toContain('data-url="/storage/music/song.mp3"')
    expect(bodyHtml).toContain('data-music-player-fallback=""')
  })

  it('renders the footnotes section with the settings-owned title and the Lexical anchor contract', async () => {
    const { bodyHtml } = await computeBodyProjections(FOOTNOTE_STATE, requireBlogSettingsBundle())
    expect(bodyHtml).toContain('<h3 id="footnotes-section-heading">尾声礼记</h3>')
    expect(bodyHtml).toContain('href="#user-content-fn-1"')
    expect(bodyHtml).toContain('<li id="user-content-fn-1">')
    expect(bodyHtml).toContain('data-footnote-backref=""')
  })
})

describe('infra/lexical/lexical-projection — feed variant (rssMode parity)', () => {
  it('degrades math to escaped TeX and code to a plain pre/code', async () => {
    const { bodyHtmlFeed } = await computeBodyProjections(RICH_STATE, requireBlogSettingsBundle())

    expect(bodyHtmlFeed).toContain('<pre><code>E=mc^2</code></pre>')
    expect(bodyHtmlFeed).not.toContain('inkling-math-card')
    expect(bodyHtmlFeed).toContain('<code class="inkling-math-inline">x^2</code>')
    expect(bodyHtmlFeed).toContain('<pre><code class="language-typescript">const a = 1 &lt; 2</code></pre>')
    expect(bodyHtmlFeed).not.toContain('data-code')
    expect(bodyHtmlFeed).not.toContain('<span class="line">')
    expect(bodyHtmlFeed).toContain('<p>after cards</p>')
  })

  it('renders the host-card feed shapes (solution unwrap, two-column flatten, music figure)', async () => {
    const { bodyHtmlFeed } = await computeBodyProjections(RICH_STATE, requireBlogSettingsBundle())

    expect(bodyHtmlFeed).toContain('<p>答案 <strong>42</strong></p>')
    expect(bodyHtmlFeed).not.toContain('solution-begin')
    expect(bodyHtmlFeed).toContain('<p>左栏</p><p>右栏</p>')
    expect(bodyHtmlFeed).not.toContain('data-pt-two-column')
    expect(bodyHtmlFeed).toContain(
      '<figure><img src="https://example.com/storage/music/cover.png" alt="Song"><audio controls="" preload="none" src="https://example.com/storage/music/song.mp3"></audio><figcaption>🎵 Song — Artist</figcaption></figure>',
    )
  })

  it('renders the music-player placeholder paragraph when the meta snapshot is absent', async () => {
    const state = parse(lexicalBodyWith([{ type: 'music-player', version: 1, playerId: 'p1' }]))
    const { bodyHtml, bodyHtmlFeed } = await computeBodyProjections(state, requireBlogSettingsBundle())
    expect(bodyHtmlFeed).toContain('<p>🎵 此文章包含音乐播放器，请访问原文收听。</p>')
    expect(bodyHtml).toContain('<div class="aplayer" data-id="p1"></div>')
  })

  it('keeps the footnotes section intact in the feed variant', async () => {
    const { bodyHtmlFeed } = await computeBodyProjections(FOOTNOTE_STATE, requireBlogSettingsBundle())
    expect(bodyHtmlFeed).toContain('<h3 id="footnotes-section-heading">尾声礼记</h3>')
  })
})

describe('infra/lexical/lexical-projection — plain text', () => {
  it('extracts the search corpus without a DOM, host-card content included', async () => {
    const { bodyText } = await computeBodyProjections(RICH_STATE, requireBlogSettingsBundle())
    expect(bodyText).toBe(
      '你好 世界\n\nHello <world> & 你好\n\nE=mc^2\n\ninline \n\nconst a = 1 < 2\n\ncover\n\nSong\nArtist\n\n左栏\n右栏\n\n答案 42\n\nafter cards',
    )
  })
})

describe('infra/lexical/lexical-projection — comment content ```math fences', () => {
  it('renders a ```math fence as KaTeX MathML and keeps other code blocks plain', async () => {
    const state = parse(
      lexicalBodyWith([
        lexicalParagraph('before'),
        { type: 'codeblock', version: 1, code: 'E=mc^2', language: 'math', caption: '', highlightedHtml: '' },
        { type: 'codeblock', version: 1, code: 'const a = 1', language: 'ts', caption: '', highlightedHtml: '' },
      ]),
    )
    const html = await computeCommentContentProjection(state)
    expect(html).toContain('inkling-math-card')
    expect(html).toContain('<math')
    expect(html).toContain('<code class="language-ts">const a = 1</code>')
  })

  it('keeps the fence as a plain code block when KaTeX rejects the TeX', async () => {
    const state = parse(
      lexicalBodyWith([
        { type: 'codeblock', version: 1, code: '\\invalid{', language: 'math', caption: '', highlightedHtml: '' },
      ]),
    )
    const html = await computeCommentContentProjection(state)
    expect(html).not.toContain('inkling-math-card')
    expect(html).toContain('language-math')
  })
})
