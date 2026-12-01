import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'

import { startRouteWarmup } from '@/route-warmup/idle-script'
import { CHUNKS_SENTINEL } from '@/route-warmup/route-warmup'

startRouteWarmup(unsafeCast<string[]>(CHUNKS_SENTINEL))
