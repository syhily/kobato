import type { ExportDOMDom } from '@kobato/document/nodes/base/export-dom'

export const HEADLESS_DOM_MISSING_MESSAGE =
  'inkling headless HTML conversion needs a DOM: pass options.dom or run where a global ' +
  'window.document exists — the jsdom fallback failed to load, which means this bundle/environment ' +
  "is broken (jsdom is a plain bundled dependency, inlined into the SEA binary), not that 'jsdom' " +
  'needs installing'

type LoadJsdom = () => Promise<ExportDOMDom>

const loadJsdom: LoadJsdom = async () => {
  const { JSDOM } = await import('jsdom')
  return new JSDOM()
}

let cachedDefaultDom: Promise<ExportDOMDom> | undefined

export async function resolveHeadlessDom(injected?: ExportDOMDom, load: LoadJsdom = loadJsdom): Promise<ExportDOMDom> {
  if (injected) {
    return injected
  }

  const browserWindow = typeof window === 'undefined' ? undefined : window
  if (browserWindow?.document) {
    return { window: browserWindow }
  }

  if (!cachedDefaultDom) {
    const pending = load()
    cachedDefaultDom = pending
    pending.catch(() => {
      if (cachedDefaultDom === pending) {
        cachedDefaultDom = undefined
      }
    })
  }

  try {
    return await cachedDefaultDom
  } catch (error) {
    throw new Error(HEADLESS_DOM_MISSING_MESSAGE, { cause: error })
  }
}

export function withHeadlessDom<T>(window: ExportDOMDom['window'], fn: () => T): T {
  if (globalThis.window !== undefined) {
    return fn()
  }
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    DOMParser: globalThis.DOMParser,
    MutationObserver: globalThis.MutationObserver,
    getComputedStyle: globalThis.getComputedStyle,
  }
  const view = window.document.defaultView
  Object.assign(globalThis, {
    window: view ?? window,
    document: window.document,
    DOMParser: view?.DOMParser ?? globalThis.DOMParser,
    MutationObserver: view?.MutationObserver ?? globalThis.MutationObserver,
    getComputedStyle: view?.getComputedStyle.bind(view) ?? globalThis.getComputedStyle,
  })
  try {
    return fn()
  } finally {
    Object.assign(globalThis, previous)
  }
}
