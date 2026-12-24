import type { TKHandle } from '@kobato/inkling/plugins/behaviour/tk-handle'
import type { ReactNode } from 'react'

import { TKHandleContext } from '@kobato/inkling/context/composer-handles'
import { createTKHandle } from '@kobato/inkling/plugins/behaviour/tk-handle'
export function createTKHandleWrapper(handle: TKHandle = createTKHandle()) {
  function TKHandleWrapper({ children }: { children: ReactNode }) {
    return <TKHandleContext.Provider value={handle}>{children}</TKHandleContext.Provider>
  }
  return { handle, wrapper: TKHandleWrapper }
}
