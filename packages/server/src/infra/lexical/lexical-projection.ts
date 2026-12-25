import type { LexicalNodeJson } from '@kobato/api/floor/lexical/node-catalog'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { LexicalStateToHtmlOptions } from '@kobato/document/headless'

import {
  KOBATO_HOST_CARD_NODE_TYPES,
  MUSIC_PLAYER_NODE_TYPE,
  SOLUTION_NODE_TYPE,
  TWO_COLUMN_NODE_TYPE,
} from '@kobato/api/floor/lexical/node-whitelist'
import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { resolveFootnotesSectionTitle } from '@kobato/api/floor/settings/presentation'
import { generateDecoratorNode, lexicalStateToHtml, lexicalStateToPlainText } from '@kobato/document/headless'
import { FEED_VARIANT_META_KIND } from '@kobato/document/headless/cards/card-html'
import {
  IMAGE_RENDER_ENV_META_KIND,
  type KobatoImageRenderEnv,
  KOBATO_IMAGE_PROPERTIES,
  kobatoImageImportSpec,
  kobatoImageTextContent,
  renderKobatoImageNode,
} from '@kobato/document/headless/cards/kobato-image'
import { MUSIC_PLAYER_CARD_PROPERTIES, renderMusicPlayerCard } from '@kobato/document/headless/cards/music-player'
import {
  renderSolutionCard,
  SOLUTION_CARD_PROPERTIES,
  solutionCardTextContent,
} from '@kobato/document/headless/cards/solution'
import {
  renderTwoColumnCard,
  TWO_COLUMN_CARD_PROPERTIES,
  twoColumnCardTextContent,
} from '@kobato/document/headless/cards/two-column'
import { KATEX_OPTIONS } from '@kobato/server/infra/lexical/katex'
import { toProjectionState } from '@kobato/server/infra/lexical/projection-state'
import { getLogger } from '@kobato/server/infra/logger'
import { deriveSlug } from '@kobato/server/infra/slug/derive'
import katex from 'katex'

export interface BodyProjections {
  bodyHtml: string
  bodyText: string
  bodyHtmlFeed: string
}

class SolutionProjectionNode extends generateDecoratorNode({
  nodeType: SOLUTION_NODE_TYPE,
  properties: SOLUTION_CARD_PROPERTIES,
  defaultRenderFn: renderSolutionCard,
}) {
  override getTextContent() {
    return solutionCardTextContent(this)
  }
}

class TwoColumnProjectionNode extends generateDecoratorNode({
  nodeType: TWO_COLUMN_NODE_TYPE,
  properties: TWO_COLUMN_CARD_PROPERTIES,
  defaultRenderFn: renderTwoColumnCard,
}) {
  override getTextContent() {
    return twoColumnCardTextContent(this)
  }
}

class MusicPlayerProjectionNode extends generateDecoratorNode({
  nodeType: MUSIC_PLAYER_NODE_TYPE,
  properties: MUSIC_PLAYER_CARD_PROPERTIES,
  defaultRenderFn: renderMusicPlayerCard,
}) {}

class KobatoImageProjectionNode extends generateDecoratorNode({
  nodeType: 'image',
  properties: KOBATO_IMAGE_PROPERTIES,
  defaultRenderFn: renderKobatoImageNode,
  importSpec: kobatoImageImportSpec,
  hasEditMode: false,
}) {
  override getTextContent() {
    return kobatoImageTextContent(this)
  }
}

function imageRenderEnv(settings: BlogSettingsBundle): KobatoImageRenderEnv {
  const assets = requireBlogSettingsSection('assets', settings)
  return {
    assetHost: assets.asset.host,
    urlTemplate: assets.storage.urlTemplate,
    localTransforms: !assets.storage.enabled,
    siteOrigin: requireBlogSettingsSection('siteIdentity', settings).website,
  }
}

const PROJECTION_EXTRA_NODES: NonNullable<LexicalStateToHtmlOptions['nodes']> = [
  SolutionProjectionNode,
  TwoColumnProjectionNode,
  MusicPlayerProjectionNode,
  KobatoImageProjectionNode,
]
const RENDERABLE_HOST_CARD_TYPES: ReadonlySet<string> = new Set(KOBATO_HOST_CARD_NODE_TYPES)

function failFast(error: Error): never {
  throw error
}

function renderOptions(feed: boolean, settings: BlogSettingsBundle): LexicalStateToHtmlOptions {
  return {
    nodes: PROJECTION_EXTRA_NODES,
    onError: failFast,
    toSlug: deriveSlug,
    resolveRenderMeta: (kind) => {
      if (kind === FEED_VARIANT_META_KIND) {
        return feed ? true : undefined
      }
      if (kind === IMAGE_RENDER_ENV_META_KIND) {
        return imageRenderEnv(settings)
      }
      return undefined
    },
    resolveExportPolicy: (key) => {
      if (key === 'footnotes-section-title') {
        return resolveFootnotesSectionTitle(requireBlogSettingsSection('content', settings))
      }
      return undefined
    },
  }
}

export function computeBodyText(state: LexicalEditorState): string {
  const renderable = toProjectionState(state, { feed: false, renderableHostCardTypes: RENDERABLE_HOST_CARD_TYPES })
  return lexicalStateToPlainText(renderable, { nodes: PROJECTION_EXTRA_NODES, onError: failFast })
}

export async function computeBodyProjections(
  state: LexicalEditorState,
  settings: BlogSettingsBundle | null,
): Promise<BodyProjections> {
  if (settings?.siteIdentity == null || settings.assets == null || settings.content == null) {
    requireBlogSettingsSection('siteIdentity', settings)
    requireBlogSettingsSection('assets', settings)
    requireBlogSettingsSection('content', settings)
    throw new Error('unreachable')
  }

  const renderable = toProjectionState(state, { feed: false, renderableHostCardTypes: RENDERABLE_HOST_CARD_TYPES })
  const feedState = toProjectionState(state, { feed: true, renderableHostCardTypes: RENDERABLE_HOST_CARD_TYPES })
  const bodyText = lexicalStateToPlainText(renderable, { nodes: PROJECTION_EXTRA_NODES, onError: failFast })
  const bodyHtml = await lexicalStateToHtml(renderable, renderOptions(false, settings))
  const bodyHtmlFeed = await lexicalStateToHtml(feedState, renderOptions(true, settings))

  return { bodyHtml, bodyText, bodyHtmlFeed }
}

export async function computeCommentContentProjection(state: LexicalEditorState): Promise<string> {
  const feedState = toProjectionState(state, { feed: true })
  renderCommentMathFences(feedState)
  return lexicalStateToHtml(feedState, { onError: failFast })
}

function renderCommentMathFences(state: LexicalEditorState): void {
  rewriteMathFences(state.root.children)
}

function rewriteMathFences(children: LexicalNodeJson[]): void {
  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    if (child.type === 'codeblock' && child.language === 'math' && child.code.trim() !== '') {
      try {
        const mathml = katex.renderToString(child.code, { ...KATEX_OPTIONS, displayMode: true })
        children[i] = { type: 'math', version: 1, tex: child.code, mathml, svg: '' }
        continue
      } catch (err) {
        getLogger('lexical.projection').warn('katex render failed for comment math fence', { error: String(err) })
      }
    }
    if ('children' in child) {
      rewriteMathFences(child.children)
    }
  }
}
