import { ExtendedTextNode, extendedTextNodeReplacement } from '@kobato/document/nodes/base/nodes/ExtendedTextNode'
import { TKNode } from '@kobato/document/nodes/base/nodes/TKNode'
import InklingComposerBase from '@kobato/inkling/components/InklingComposerBase'
import InklingNestedComposer from '@kobato/inkling/components/InklingNestedComposer'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
import { useCollaborationContext } from '@lexical/react/LexicalCollaborationContext'
import { render, screen } from '@testing-library/react'
import { createEditor } from 'lexical'
import { Component, type ReactNode, useEffect } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const OUTSIDE_THREW = Symbol('outside-threw')

const collabMock = vi.hoisted(() => ({
  factoryCalls: 0,
  topYjsDocMap: undefined as unknown,
  nestedYjsDocMap: undefined as unknown,
  outside: [] as unknown[],
}))

vi.mock('@kobato/inkling/components/InklingCollaborationPlugin', async () => {
  collabMock.factoryCalls += 1
  const { useCollaborationContext: useContext_ } = await import('@lexical/react/LexicalCollaborationContext')
  const { useEffect: useEffect_ } = await import('react')
  function MockInklingCollaborationPlugin() {
    const context = useContext_()
    useEffect_(() => {
      collabMock.topYjsDocMap = context.yjsDocMap
    }, [context])
    return null
  }
  return {
    default: MockInklingCollaborationPlugin,
    NestedInklingCollaborationPlugin: () => null,
  }
})

vi.mock('@kobato/inkling/services/collaboration', async () => {
  const { noopWebsocketProviderFactory } = await import('@kobato/inkling/context/InklingCollaborationContext')
  return {
    createWebsocketProviderFactory: () => noopWebsocketProviderFactory,
  }
})

function NestedCollabProbe() {
  const context = useCollaborationContext()
  useEffect(() => {
    collabMock.nestedYjsDocMap = context.yjsDocMap
  }, [context])
  return null
}

function OutsideCollabProbe() {
  const context = useCollaborationContext()
  useEffect(() => {
    collabMock.outside.push(context.yjsDocMap)
  }, [context])
  return null
}

class OutsideProbeBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  override state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  override componentDidCatch() {
    collabMock.outside.push(OUTSIDE_THREW)
  }
  override render() {
    return this.state.error ? null : this.props.children
  }
}

function renderOutsideProbe() {
  return (
    <OutsideProbeBoundary>
      <OutsideCollabProbe />
    </OutsideProbeBoundary>
  )
}

function flushMicrotasks(): Promise<void> {
  return new Promise((resolvePromise) => {
    setTimeout(resolvePromise, 0)
  })
}

describe('collaboration context ancestry', () => {
  beforeEach(() => {
    collabMock.outside.length = 0
  })

  it('inside readers share one collaboration context that a reader outside the composer does NOT get', async () => {
    const nestedEditor = createEditor({
      namespace: 'nested',
      nodes: [ExtendedTextNode, extendedTextNodeReplacement, TKNode],
      onError: () => undefined,
    })
    render(
      <>
        <InklingComposerBase
          enableMultiplayer
          multiplayerDocId="doc-1"
          multiplayerEndpoint="wss://collab.example"
          nodes={TEST_COMPOSER_NODES}
        >
          <InklingNestedComposer initialEditor={nestedEditor}>
            <NestedCollabProbe />
          </InklingNestedComposer>
        </InklingComposerBase>
        {renderOutsideProbe()}
      </>,
    )

    await vi.waitFor(() => expect(collabMock.topYjsDocMap).toBeDefined())
    await vi.waitFor(() => expect(collabMock.nestedYjsDocMap).toBeDefined())
    await vi.waitFor(() => expect(collabMock.outside).toHaveLength(1))
    expect(collabMock.nestedYjsDocMap).toBe(collabMock.topYjsDocMap)
    expect(collabMock.outside[0] === OUTSIDE_THREW || collabMock.outside[0] !== collabMock.topYjsDocMap).toBe(true)
  })

  it('tripwire: two bare readers without any provider hit the SAME fallback, so a fallen-back inside reader cannot pass the outside assertion', () => {
    render(
      <>
        {renderOutsideProbe()}
        {renderOutsideProbe()}
      </>,
    )
    expect(collabMock.outside).toHaveLength(2)
    expect(collabMock.outside[0] === OUTSIDE_THREW || collabMock.outside[0] === collabMock.outside[1]).toBe(true)
  })

  it('never loads the collaboration plugin chunk when multiplayer is off', async () => {
    const factoryCallsBefore = collabMock.factoryCalls
    render(
      <InklingComposerBase nodes={TEST_COMPOSER_NODES}>
        <div data-testid="plain-child" />
      </InklingComposerBase>,
    )
    await screen.findByTestId('plain-child')
    await flushMicrotasks()
    await flushMicrotasks()
    expect(collabMock.factoryCalls).toBe(factoryCallsBefore)
  })
})
