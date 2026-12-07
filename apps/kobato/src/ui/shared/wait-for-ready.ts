export type ReadyOutcome =
  | { readonly outcome: 'ready' }
  | { readonly outcome: 'timeout' }
  | { readonly outcome: 'aborted' }

const INTERVAL_MS = 2000
const MAX_ATTEMPTS = 150

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve()
      return
    }
    const settle = () => {
      signal.removeEventListener('abort', settle)
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(settle, ms)
    signal.addEventListener('abort', settle, { once: true })
  })
}

export async function waitForReady(signal: AbortSignal): Promise<ReadyOutcome> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (signal.aborted) {
      return { outcome: 'aborted' }
    }
    try {
      const res = await fetch('/ready', { cache: 'no-store', signal })
      if (res.ok) {
        return { outcome: 'ready' }
      }
    } catch {}
    await delay(INTERVAL_MS, signal)
  }
  return signal.aborted ? { outcome: 'aborted' } : { outcome: 'timeout' }
}
