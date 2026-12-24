import { storageObjectInputSchema, storageObjectOutputSchema } from '../../contracts/public/storage'
import { defineProcedure } from '../define-procedure'

export const storageContract = {
  object: defineProcedure({ method: 'GET', path: '/storage/object' }, { publicRead: true })
    .input(storageObjectInputSchema)
    .output(storageObjectOutputSchema),
}
