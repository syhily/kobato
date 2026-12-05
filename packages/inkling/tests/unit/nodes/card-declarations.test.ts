import type { LexicalNode } from 'lexical'
import type { ReactNode } from 'react'

import { kobatoInklingLabelsEnUS } from '@kobato/api/floor/i18n/inkling-labels/en-US'
import { AudioNode } from '@kobato/document/nodes/AudioNode'
import { generateDecoratorNode } from '@kobato/document/nodes/base/generate-decorator-node'
import { BookmarkNode } from '@kobato/document/nodes/BookmarkNode'
import { ButtonNode } from '@kobato/document/nodes/ButtonNode'
import { CalloutNode } from '@kobato/document/nodes/CalloutNode'
import { resolveCardInsertCommand, resolveCardMenuCommand } from '@kobato/document/nodes/cards/card-commands'
import { CARD_WRAPPER_NODES } from '@kobato/document/nodes/cards/card-wrappers'
import { defineCard } from '@kobato/document/nodes/cards/host-cards'
import { CARD_DECLARATIONS, type AnyCardDeclaration, type CardNodeType } from '@kobato/document/nodes/cards/index'
import { CodeBlockNode } from '@kobato/document/nodes/CodeBlockNode'
import { FileNode } from '@kobato/document/nodes/FileNode'
import { GalleryNode } from '@kobato/document/nodes/GalleryNode'
import { HorizontalRuleNode } from '@kobato/document/nodes/HorizontalRuleNode'
import { HtmlNode } from '@kobato/document/nodes/HtmlNode'
import { ImageNode } from '@kobato/document/nodes/ImageNode'
import { ToggleNode } from '@kobato/document/nodes/ToggleNode'
import { VideoNode } from '@kobato/document/nodes/VideoNode'
import { renderHorizontalRuleCard } from '@kobato/inkling/components/ui/cards/HorizontalRuleCard'
import { DEFAULT_LABELS } from '@kobato/inkling/labels/inkling-labels'
import { renderAudioCard } from '@kobato/inkling/nodes/AudioNodeComponent'
import { renderBookmarkCard } from '@kobato/inkling/nodes/BookmarkNodeComponent'
import { renderButtonCard } from '@kobato/inkling/nodes/ButtonNodeComponent'
import { renderCalloutCard } from '@kobato/inkling/nodes/CalloutNodeComponent'
import { CARD_DECORATE_TARGETS, getCardDecorateTarget } from '@kobato/inkling/nodes/cards/card-decorate'
import { getCardToolbarLabel } from '@kobato/inkling/nodes/cards/card-facts'
import { CARD_INSERT_COMMANDS, getCardInsertRegistrations } from '@kobato/inkling/nodes/cards/card-insert-commands'
import { getCardDragIcon } from '@kobato/inkling/nodes/cards/card-menus'
import { renderCodeBlockCard } from '@kobato/inkling/nodes/CodeBlockNodeComponent'
import { renderFileCard } from '@kobato/inkling/nodes/FileNodeComponent'
import { FootnoteDefinitionNode } from '@kobato/inkling/nodes/FootnoteDefinitionNode'
import { renderFootnoteDefinitionCard } from '@kobato/inkling/nodes/FootnoteDefinitionNodeComponent'
import { renderGalleryCard } from '@kobato/inkling/nodes/GalleryNodeComponent'
import { renderHeaderCard } from '@kobato/inkling/nodes/header/HeaderNodeComponent'
import { HeaderNode } from '@kobato/inkling/nodes/HeaderNode'
import { renderHtmlCard } from '@kobato/inkling/nodes/HtmlNodeComponent'
import { renderImageCard } from '@kobato/inkling/nodes/ImageNodeComponent'
import { MathNode } from '@kobato/inkling/nodes/MathNode'
import { renderMathCard } from '@kobato/inkling/nodes/MathNodeComponent'
import { renderToggleCard } from '@kobato/inkling/nodes/ToggleNodeComponent'
import { renderVideoCard } from '@kobato/inkling/nodes/VideoNodeComponent'
import { getCardMenu } from '@kobato/inkling/tests/utils/card-menu'
import { createTestEditor } from '@kobato/inkling/tests/utils/test-editor'
import { createHeadlessEditor } from '@lexical/headless'
import { createCommand } from 'lexical'
import { isValidElement } from 'react'
import { describe, expect, it } from 'vitest'

interface ExpectedCardRender {
  render(node: LexicalNode): ReactNode
}

const EXPECTED_DECORATE_RENDERS: Record<CardNodeType, ExpectedCardRender> = {
  audio: { render: renderAudioCard },
  bookmark: { render: renderBookmarkCard },
  button: { render: renderButtonCard },
  callout: { render: renderCalloutCard },
  codeblock: { render: renderCodeBlockCard },
  file: { render: renderFileCard },
  footnotedefinition: { render: renderFootnoteDefinitionCard },
  gallery: { render: renderGalleryCard },
  header: { render: renderHeaderCard },
  horizontalrule: { render: renderHorizontalRuleCard },
  html: { render: renderHtmlCard },
  image: { render: renderImageCard },
  math: { render: renderMathCard },
  toggle: { render: renderToggleCard },
  video: { render: renderVideoCard },
}

const KNOWN_UNTRANSLATED_MENU_KEYS = ['menu.gif.desc', 'menu.gif.label']

function collectFromConstructedCards<T>(
  collect: (node: InstanceType<(typeof CARD_WRAPPER_NODES)[number]['node']>) => T,
): Map<string, T> {
  const editor = createHeadlessEditor({ nodes: CARD_WRAPPER_NODES.map((card) => card.node), onError: () => undefined })
  const collected = new Map<string, T>()
  editor.update(() => {
    for (const card of CARD_WRAPPER_NODES) {
      collected.set(card.nodeType, collect(new card.node({})))
    }
  })
  return collected
}

describe('card declarations as the single source of truth', () => {
  it('pairs every declaration with a wrapper node class', () => {
    expect(CARD_WRAPPER_NODES.map((card) => card.nodeType)).toEqual(CARD_DECLARATIONS.map((card) => card.nodeType))
    for (const card of CARD_WRAPPER_NODES) {
      expect(typeof card.node).toBe('function')
    }
  })

  it('pairs every declaration with its decorate render binding', () => {
    expect(CARD_DECORATE_TARGETS.map((target) => target.nodeType)).toEqual(
      CARD_DECLARATIONS.map((card) => card.nodeType),
    )

    const editor = createTestEditor({ nodes: CARD_WRAPPER_NODES.map((card) => card.node) })
    editor.update(() => {
      for (const card of CARD_WRAPPER_NODES) {
        const node = new card.node({})
        const nestedEditors = 'nestedEditors' in card ? (card.nestedEditors ?? []) : []
        for (const spec of nestedEditors) {
          Reflect.set(node, `__${spec.name}`, {})
        }
        const target = CARD_DECORATE_TARGETS.find((candidate) => candidate.nodeType === card.nodeType)
        expect(target, card.nodeType).toBeDefined()
        const rendered = target?.render(node)
        const expectedRender = EXPECTED_DECORATE_RENDERS[card.nodeType].render(node)
        if (!isValidElement(rendered) || !isValidElement(expectedRender)) {
          throw new Error(`${card.nodeType} decorate render did not produce a React element`)
        }
        expect(rendered.type, card.nodeType).toBe(expectedRender.type)
        expect(rendered, card.nodeType).toEqual(expectedRender)
      }
    })
  })

  it('derives the insert command from the declaration node type', () => {
    const insertNodeTypes = CARD_DECLARATIONS.filter((card) => 'insert' in card && card.insert !== undefined).map(
      (card) => card.nodeType,
    )

    expect(CARD_INSERT_COMMANDS.map((registration) => registration.nodeType).sort()).toEqual(insertNodeTypes.sort())
    for (const registration of CARD_INSERT_COMMANDS) {
      expect(registration.command).toBe(resolveCardInsertCommand(registration.nodeType))
    }
  })

  it('derives each card menu from the declaration menu spec', () => {
    for (const declaration of CARD_DECLARATIONS) {
      const menu = 'menu' in declaration ? declaration.menu : undefined
      const resolved = getCardMenu(declaration.nodeType)

      if (!menu) {
        expect(declaration.nodeType).toBe('footnotedefinition')
        expect(resolved).toBeUndefined()
        continue
      }
      expect(resolved?.map((item) => item.label)).toEqual(menu.map((entry) => entry.label))

      expect(resolved?.map((item) => item.insertCommand)).toEqual(
        menu.map((entry) => resolveCardMenuCommand(entry.command, declaration.nodeType)),
      )

      for (const item of resolved ?? []) {
        expect(typeof item.Icon).toBe('function')
      }
    }
  })

  it('derives every translatable menu label key, and leaves exactly the known untranslated GIF keys', () => {
    const isCardMenuKey = (key: string): boolean =>
      key.startsWith('menu.') && !key.startsWith('menu.section.') && !key.startsWith('menu.host.')
    const derived = new Set(Object.keys(DEFAULT_LABELS).filter(isCardMenuKey))
    const translatable = new Set(Object.keys(kobatoInklingLabelsEnUS).filter(isCardMenuKey))

    expect(
      [...translatable].filter((key) => !derived.has(key)),
      'a menu label key the overlays translate is no longer derived from any card menu',
    ).toEqual([])
    expect(
      [...derived].filter((key) => !translatable.has(key)).sort(),
      "these keys are declared in the editor's closed label type and derived from the image card's GIF menu entry, but no locale overlay carries them, so the GIF menu falls back to English in every locale until copy is authored in all four catalogs (ADR-0005)",
    ).toEqual(KNOWN_UNTRANSLATED_MENU_KEYS)
  })

  it('resolves every derived menu label key to a non-empty string', () => {
    for (const key of Object.keys(DEFAULT_LABELS)) {
      if (!key.startsWith('menu.') || key.startsWith('menu.section.')) {
        continue
      }
      const value: unknown = Reflect.get(DEFAULT_LABELS, key)
      expect(value, key).toMatch(/\S/)
    }
  })

  it('resolves a drag icon for every draggable card', () => {
    for (const declaration of CARD_DECLARATIONS) {
      if (declaration.nodeType === 'footnotedefinition') {
        expect(getCardDragIcon(declaration.nodeType)).toBeUndefined()
        continue
      }
      expect(typeof getCardDragIcon(declaration.nodeType)).toBe('function')
    }
  })

  it('registers the same assembled class each shim exports', () => {
    const SHIM_CLASSES = {
      audio: AudioNode,
      bookmark: BookmarkNode,
      button: ButtonNode,
      callout: CalloutNode,
      codeblock: CodeBlockNode,
      file: FileNode,
      footnotedefinition: FootnoteDefinitionNode,
      gallery: GalleryNode,
      header: HeaderNode,
      horizontalrule: HorizontalRuleNode,
      html: HtmlNode,
      image: ImageNode,
      math: MathNode,
      toggle: ToggleNode,
      video: VideoNode,
    } satisfies Record<CardNodeType, unknown>
    for (const card of CARD_WRAPPER_NODES) {
      expect(card.node).toBe(SHIM_CLASSES[card.nodeType])
    }
  })

  it('exposes exactly the getDataset keys its declaration spec names', () => {
    const datasetsByCard = collectFromConstructedCards((node) => node.getDataset())
    for (const card of CARD_WRAPPER_NODES) {
      const declaration: AnyCardDeclaration | undefined = CARD_DECLARATIONS.find(
        (entry) => entry.nodeType === card.nodeType,
      )
      const dataset = datasetsByCard.get(card.nodeType) ?? {}
      for (const spec of declaration?.transientProps ?? []) {
        if (spec.datasetKey) {
          expect(dataset, `${card.nodeType} transient ${spec.name}`).toHaveProperty(spec.datasetKey)
        } else {
          expect(dataset, `${card.nodeType} transient ${spec.name}`).not.toHaveProperty(spec.name)
        }
      }
      for (const spec of declaration?.nestedEditors ?? []) {
        expect(dataset, card.nodeType).toHaveProperty(spec.name)
        if (spec.exposeInitialStateInDataset === false) {
          expect(dataset, card.nodeType).not.toHaveProperty(`${spec.name}InitialState`)
        } else {
          expect(dataset, card.nodeType).toHaveProperty(`${spec.name}InitialState`)
        }
      }
    }
  })
})

describe('built-in derived views with a host card present', () => {
  const REGRESSION_PROBE_COMMAND = createCommand('REGRESSION_PROBE_COMMAND')

  const probe = defineCard({
    nodeType: 'regressionProbe',
    baseNode: generateDecoratorNode({ nodeType: 'regressionProbe' }),
    transientProps: [{ name: 'probeFlag' }],
    menu: [{ label: 'Probe', labelKey: 'probe', icon: 'audio', command: REGRESSION_PROBE_COMMAND, matches: ['probe'] }],
    toolbarLabel: 'regression-probe',
    render: () => null,
  })

  it('keeps the built-in registry projections untouched', () => {
    expect(CARD_WRAPPER_NODES.map((card) => card.nodeType)).toEqual(CARD_DECLARATIONS.map((card) => card.nodeType))
    expect(CARD_DECORATE_TARGETS.map((target) => target.nodeType)).toEqual(
      CARD_DECLARATIONS.map((card) => card.nodeType),
    )
    expect(CARD_INSERT_COMMANDS.map((registration) => registration.nodeType).sort()).toEqual(
      CARD_DECLARATIONS.filter((card) => 'insert' in card && card.insert !== undefined)
        .map((card) => card.nodeType)
        .sort(),
    )
  })

  it('keeps resolving built-in facts from the declarations', () => {
    expect(getCardMenu('audio')?.[0]?.label).toBe('Audio')
    expect(typeof getCardDragIcon('audio')).toBe('function')
    expect(getCardDecorateTarget('audio')?.nodeType).toBe('audio')
    expect(getCardToolbarLabel('audio')).toBe('audio')

    expect(getCardMenu('regressionProbe')?.[0]?.label).toBe('Probe')
    expect(getCardToolbarLabel('regressionProbe')).toBe('regression-probe')
    expect(getCardInsertRegistrations().some((registration) => registration.nodeType === 'audio')).toBe(true)
  })

  it('adopts the host card spec on the assembled class', () => {
    const editor = createHeadlessEditor({ nodes: [probe.node], onError: () => undefined })
    editor.update(() => {
      const node = new probe.node({})
      expect(node).toHaveProperty('__probeFlag')
      const dataset = node.getDataset()
      expect(dataset).not.toHaveProperty('probeFlag')
    })
  })
})
