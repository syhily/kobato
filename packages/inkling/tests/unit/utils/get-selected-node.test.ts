import type { RangeSelection } from 'lexical'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { getSelectedNode } from '@kobato/inkling/utils/get-selected-node'
import { $isAtNodeEnd } from '@lexical/selection'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@lexical/selection', () => ({
  $isAtNodeEnd: vi.fn(),
}))

describe('getSelectedNode', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns the anchor node when anchor and focus are the same', () => {
    const node = { key: 'node' }
    const selection = testFixture<RangeSelection>({
      anchor: { getNode: () => node },
      focus: { getNode: () => node },
      isBackward: () => false,
    })

    expect(getSelectedNode(selection)).toBe(node)
  })

  it('returns the anchor node when moving backward and focus is at the end', () => {
    const anchorNode = { key: 'anchor' }
    const focusNode = { key: 'focus' }
    const selection = testFixture<RangeSelection>({
      anchor: { getNode: () => anchorNode },
      focus: { getNode: () => focusNode },
      isBackward: () => true,
    })

    vi.mocked($isAtNodeEnd).mockReturnValue(true)

    expect(getSelectedNode(selection)).toBe(anchorNode)
  })

  it('returns the focus node when moving backward and focus is not at the end', () => {
    const anchorNode = { key: 'anchor' }
    const focusNode = { key: 'focus' }
    const selection = testFixture<RangeSelection>({
      anchor: { getNode: () => anchorNode },
      focus: { getNode: () => focusNode },
      isBackward: () => true,
    })

    vi.mocked($isAtNodeEnd).mockReturnValue(false)

    expect(getSelectedNode(selection)).toBe(focusNode)
  })

  it('returns the focus node when moving forward and anchor is at the end', () => {
    const anchorNode = { key: 'anchor' }
    const focusNode = { key: 'focus' }
    const selection = testFixture<RangeSelection>({
      anchor: { getNode: () => anchorNode },
      focus: { getNode: () => focusNode },
      isBackward: () => false,
    })

    vi.mocked($isAtNodeEnd).mockReturnValue(true)

    expect(getSelectedNode(selection)).toBe(focusNode)
  })

  it('returns the anchor node when moving forward and anchor is not at the end', () => {
    const anchorNode = { key: 'anchor' }
    const focusNode = { key: 'focus' }
    const selection = testFixture<RangeSelection>({
      anchor: { getNode: () => anchorNode },
      focus: { getNode: () => focusNode },
      isBackward: () => false,
    })

    vi.mocked($isAtNodeEnd).mockReturnValue(false)

    expect(getSelectedNode(selection)).toBe(anchorNode)
  })
})
