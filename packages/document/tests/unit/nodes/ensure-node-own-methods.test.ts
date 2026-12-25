import { ensureLexicalNodeOwnMethods } from '@kobato/document/nodes/base/ensure-node-own-methods'
import { describe, expect, it } from 'vitest'

describe('ensureLexicalNodeOwnMethods', () => {
  function makeHierarchy() {
    class GeneratedBase {
      static getType() {
        return 'generated'
      }
      static clone(_node: InstanceType<typeof GeneratedBase>) {
        return new GeneratedBase()
      }
      static importJSON() {
        return new GeneratedBase()
      }
      exportJSON() {
        return { type: 'generated', version: 1 }
      }
    }
    class BaseNode extends GeneratedBase {
      static importDOM() {
        return {}
      }
    }
    class OuterNode extends BaseNode {
      decorate() {
        return null
      }
    }
    return { GeneratedBase, OuterNode }
  }

  it('static methods should be own properties on the class that defines them', () => {
    const { GeneratedBase } = makeHierarchy()
    expect(Object.hasOwn(GeneratedBase, 'getType')).toBe(true)
    expect(Object.hasOwn(GeneratedBase, 'clone')).toBe(true)
    expect(Object.hasOwn(GeneratedBase, 'importJSON')).toBe(true)
  })

  it('inherited static methods should NOT be own properties on subclass', () => {
    const { OuterNode } = makeHierarchy()
    expect(Object.hasOwn(OuterNode, 'getType')).toBe(false)
    expect(Object.hasOwn(OuterNode, 'clone')).toBe(false)
    expect(Object.hasOwn(OuterNode, 'importJSON')).toBe(false)
  })

  it('inherited instance methods should NOT be own properties on subclass prototype', () => {
    const { OuterNode } = makeHierarchy()
    expect(Object.hasOwn(OuterNode.prototype, 'exportJSON')).toBe(false)
  })

  it('should copy inherited static methods as own properties', () => {
    const { OuterNode } = makeHierarchy()
    ensureLexicalNodeOwnMethods(OuterNode)

    expect(Object.hasOwn(OuterNode, 'getType')).toBe(true)
    expect(Object.hasOwn(OuterNode, 'clone')).toBe(true)
    expect(Object.hasOwn(OuterNode, 'importJSON')).toBe(true)

    expect(OuterNode.getType()).toBe('generated')
  })

  it('should copy inherited exportJSON as own property on prototype', () => {
    const { OuterNode } = makeHierarchy()
    ensureLexicalNodeOwnMethods(OuterNode)

    expect(Object.hasOwn(OuterNode.prototype, 'exportJSON')).toBe(true)

    const node = new OuterNode()
    expect(node.exportJSON()).toEqual({ type: 'generated', version: 1 })
  })

  it('should preserve overridden methods', () => {
    const { GeneratedBase } = makeHierarchy()
    class ChildWithOverride extends GeneratedBase {
      static getType() {
        return 'child-override'
      }
      exportJSON() {
        return { type: 'child-override', version: 2 }
      }
    }

    expect(Object.hasOwn(ChildWithOverride, 'getType')).toBe(true)
    expect(Object.hasOwn(ChildWithOverride.prototype, 'exportJSON')).toBe(true)

    ensureLexicalNodeOwnMethods(ChildWithOverride)

    expect(ChildWithOverride.getType()).toBe('child-override')
    expect(new ChildWithOverride().exportJSON()).toEqual({ type: 'child-override', version: 2 })
  })

  it('should handle non-function inputs gracefully', () => {
    expect(() => ensureLexicalNodeOwnMethods(null)).not.toThrow()
    expect(() => ensureLexicalNodeOwnMethods(undefined)).not.toThrow()
    expect(() => ensureLexicalNodeOwnMethods('not a class')).not.toThrow()
    expect(() => ensureLexicalNodeOwnMethods(42)).not.toThrow()
  })

  it('should make methods writable and configurable', () => {
    const { OuterNode } = makeHierarchy()
    ensureLexicalNodeOwnMethods(OuterNode)

    const desc = Object.getOwnPropertyDescriptor(OuterNode, 'getType')
    expect(desc?.writable).toBe(true)
    expect(desc?.configurable).toBe(true)

    const protoDesc = Object.getOwnPropertyDescriptor(OuterNode.prototype, 'exportJSON')
    expect(protoDesc?.writable).toBe(true)
    expect(protoDesc?.configurable).toBe(true)
  })

  it('should be idempotent (safe to call multiple times)', () => {
    const { OuterNode } = makeHierarchy()
    ensureLexicalNodeOwnMethods(OuterNode)
    ensureLexicalNodeOwnMethods(OuterNode)

    expect(Object.hasOwn(OuterNode, 'getType')).toBe(true)
    expect(OuterNode.getType()).toBe('generated')
  })
})
