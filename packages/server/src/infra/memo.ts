export function createPromiseMemo<T>(loader: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null
  return () => {
    if (pending === null) {
      pending = loader().catch((error: unknown) => {
        pending = null
        throw error
      })
    }
    return pending
  }
}
