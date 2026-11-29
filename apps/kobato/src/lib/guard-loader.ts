import type { Role } from '@kobato/api/floor/auth/roles'

import { awaitRootBootstrap, requireRoleFromBootstrap } from '@/lib/root-bootstrap'

interface GuardLoaderArgs {
  request: Request
}

export function guardLoader(min: Role): (args: GuardLoaderArgs) => Promise<null> {
  return async ({ request }: GuardLoaderArgs): Promise<null> => {
    const boot = await awaitRootBootstrap()
    requireRoleFromBootstrap(boot, min, { pathname: new URL(request.url).pathname })
    return null
  }
}
