import { storageObjectInputSchema, storageObjectOutputSchema } from '../../contracts/public/storage'
import { defineQuery } from '../define-procedure'

export const storageContract = {
  object: defineQuery({ publicRead: true }).input(storageObjectInputSchema).output(storageObjectOutputSchema),
}
