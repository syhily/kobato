export interface StorageTransformRequest {
  width: number
  height: number
  quality: number | null
}

export const MAX_TRANSFORM_DIMENSION = 4096
export const MAX_TRANSFORM_QUALITY = 100

function parseTransformParam(value: string | null, max: number): number | null {
  if (value === null || !/^\d+$/.test(value)) {
    return null
  }
  const parsed = Number(value)
  return parsed >= 1 && parsed <= max ? parsed : null
}

export function parseTransformRequest(search: string): StorageTransformRequest | null {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const width = parseTransformParam(params.get('w'), MAX_TRANSFORM_DIMENSION)
  const height = parseTransformParam(params.get('h'), MAX_TRANSFORM_DIMENSION)
  if (width === null || height === null) {
    return null
  }
  return { width, height, quality: parseTransformParam(params.get('q'), MAX_TRANSFORM_QUALITY) }
}
