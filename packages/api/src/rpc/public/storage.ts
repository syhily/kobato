import { storageObjectInputSchema, storageObjectOutputSchema } from '@kobato/api/contracts/public/storage'
import { defineQuery } from '@kobato/api/rpc/define-procedure'

export const storageContract = {
  object: defineQuery({ access: 'public', publicRead: true })
    .input(storageObjectInputSchema)
    .output(storageObjectOutputSchema),
}
