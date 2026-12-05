import { MAX_CACHE_TTL_SECONDS, MIN_CACHE_TTL_SECONDS } from '@kobato/api/floor/settings/cache-bucket'

export const SECONDS_PER_HOUR = 60 * 60
export const MIN_TTL_HOURS = MIN_CACHE_TTL_SECONDS / SECONDS_PER_HOUR
export const MAX_TTL_HOURS = MAX_CACHE_TTL_SECONDS / SECONDS_PER_HOUR
