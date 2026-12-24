import { notFound } from '@/server/content-response'

function requirePngStem(filename: string | undefined): string {
  if (!filename?.endsWith('.png')) {
    notFound()
  }
  return filename.slice(0, -'.png'.length)
}

export function pngStem(params: { filename?: string }): string {
  return requirePngStem(params.filename)
}

export function calendarPngParams(params: { year?: string; filename?: string }): { year: string; time: string } {
  if (params.year === undefined) {
    notFound()
  }
  return { year: params.year, time: requirePngStem(params.filename) }
}
