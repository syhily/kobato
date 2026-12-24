import { BACKUP_FILE_MAX_BYTES } from '@kobato/api/contracts/account/setup'
import { TUS_BASE_PATHS } from '@kobato/api/contracts/primitives'
import { accountSetupContract } from '@kobato/api/rpc/account/setup'

import { descriptorFor } from '../../../infra/http/errors'
import { implementPublic, localizedOrpcErrorDescriptor, rateLimitByIp } from '../../orpc-base'
import { admitStagedUpload, stagedUploadProcedures, stagedUploadTicket } from '../uploads-shared'
import { setupGuard } from './setup-shared'

const impl = implementPublic({
  append: accountSetupContract.uploads.append,
  status: accountSetupContract.uploads.status,
  terminate: accountSetupContract.uploads.terminate,
}).use(setupGuard)

const createImpl = implementPublic({ create: accountSetupContract.uploads.create })
  .use(setupGuard)
  .use(rateLimitByIp('setupUploadCreate', { windowSeconds: 3600, maxAttempts: 5 }))

const create = createImpl.create.handler(async ({ input, context }) => {
  if (input.file.byteLength > BACKUP_FILE_MAX_BYTES) {
    throw localizedOrpcErrorDescriptor(context, 'PAYLOAD_TOO_LARGE', descriptorFor('backup.error.uploadTooLarge'))
  }
  const record = await admitStagedUpload(context, {
    scope: 'account-setup',
    ownerKey: context.session.id,
    payload: input,
  })
  return stagedUploadTicket(record, TUS_BASE_PATHS['account-setup'])
})

const uploads = stagedUploadProcedures({
  scope: 'account-setup',
  ownerKey: (context) => context.session.id,
})

const append = impl.append.handler(uploads.append)
const status = impl.status.handler(uploads.status)
const terminate = impl.terminate.handler(uploads.terminate)

export const setupUploadsRouter = {
  ...createImpl.router({ create }),
  ...impl.router({ append, status, terminate }),
}
