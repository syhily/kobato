export function injectWarmupChunks(script: string, chunks: string[], sentinel: string): string {
  const pattern = new RegExp(`["'\`]${sentinel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'\`]`)
  return script.replace(pattern, () => JSON.stringify(chunks))
}
