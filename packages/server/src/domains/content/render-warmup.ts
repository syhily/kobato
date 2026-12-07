export interface OgWarmTarget {
  slug: string
  title: string
  summary: string
  cover: string
}

export type ContentRenderWarmup = (og: OgWarmTarget) => void

let impl: ContentRenderWarmup | null = null

export function wireContentRenderWarmup(next: ContentRenderWarmup): void {
  impl = next
}

export function warmContentRenderCaches(og: OgWarmTarget): void {
  const warm = impl
  if (warm === null) {
    throw new Error('content render warm-up ran before wireContentRenderWarmup')
  }
  warm(og)
}
