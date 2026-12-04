import slugify from 'slugify'
import z from 'zod'

export const SLUG_MAX = 80

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function toSlug(text: string): string {
  return slugify(text.replace(/-/g, ' '), { strict: true, lower: true })
}

export const slugShapeSchema = z.string().trim().max(SLUG_MAX).regex(SLUG_PATTERN, 'validation.slug.format')
