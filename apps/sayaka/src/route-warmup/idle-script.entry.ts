import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { CHUNKS_SENTINEL } from '@kobato/base/distribution/route-warmup'

import { startRouteWarmup } from '@/route-warmup/idle-script'

startRouteWarmup(unsafeCast<string[]>(CHUNKS_SENTINEL))
