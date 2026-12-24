import { githubContract } from '@kobato/api/rpc/public/github'
import { ORPCError } from '@orpc/server'

import { fetchGithubAvatarDataUrl } from '../../../domains/comments/services/avatar'
import { fetchLatestRelease } from '../../../domains/update/release'
import { DomainError } from '../../../infra/http/errors'
import { implementPublic, resourceRateLimit } from '../../orpc-base'

const impl = implementPublic(githubContract)

const avatar = impl.avatar.use(resourceRateLimit).handler(async () => {
  return { avatar: await fetchGithubAvatarDataUrl() }
})

const release = impl.release.use(resourceRateLimit).handler(async () => {
  try {
    return await fetchLatestRelease()
  } catch (err) {
    if (err instanceof DomainError) {
      throw new ORPCError('INTERNAL_SERVER_ERROR', { message: err.message })
    }
    throw err
  }
})

export const githubRouter = impl.router({
  avatar,
  release,
})
