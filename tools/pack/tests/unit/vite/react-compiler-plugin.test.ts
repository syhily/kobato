import { reactCompilerPlugin } from '@kobato/pack/vite/react-compiler-plugin'
import { describe, expect, it, vi } from 'vitest'

function makeContext(consumer: 'client' | 'server' | undefined) {
  return {
    environment: consumer === undefined ? undefined : { config: { consumer } },
    warn: vi.fn(),
    error: vi.fn(() => {
      throw new Error('fatal diagnostic raised')
    }),
  }
}

function codeOf(result: unknown): string {
  if (typeof result === 'object' && result !== null && 'code' in result && typeof result.code === 'string') {
    return result.code
  }
  throw new TypeError('the transform did not return a code string')
}

async function runTransform(
  code: string,
  id: string,
  consumer: 'client' | 'server' | undefined = 'client',
): Promise<unknown> {
  const plugin = reactCompilerPlugin()
  const hooks = typeof plugin.transform === 'object' ? plugin.transform.handler : plugin.transform
  if (typeof hooks !== 'function') {
    throw new TypeError('reactCompilerPlugin exposes no transform handler')
  }
  return Reflect.apply(hooks, makeContext(consumer), [code, id])
}

describe('reactCompilerPlugin', () => {
  it('memoizes a client component while preserving JSX', async () => {
    const source = [
      "import { useState } from 'react'",
      '',
      'export function Counter({ start }: { start: number }) {',
      '  const [n, setN] = useState(start)',
      '  const doubled = n * 2',
      '  return <button onClick={() => setN(n + 1)}>{doubled}</button>',
      '}',
    ].join('\n')

    const result = await runTransform(source, '/src/ui/counter.tsx')

    expect(result).not.toBeNull()
    const code = codeOf(result)
    expect(code).toContain('react/compiler-runtime')
    expect(code).toContain('_c(')
    expect(code).toContain('<button')
  }, 30_000)

  it('skips server environments', async () => {
    const result = await runTransform('export function A() { return null }', '/src/ui/a.tsx', 'server')
    expect(result).toBeNull()
  })

  it('skips files without component/hook signals', async () => {
    const result = await runTransform('export const value = computeTotal(items)', '/src/shared/utils/x.ts', 'client')
    expect(result).toBeNull()
  })

  it('raises fatal diagnostics', async () => {
    await expect(runTransform('export function A( {', '/src/ui/broken.tsx')).rejects.toThrow('fatal diagnostic raised')
  })
})
