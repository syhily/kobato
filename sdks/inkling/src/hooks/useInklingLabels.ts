import type { InklingLabels } from '@kobato/inkling/labels/inkling-labels'

import InklingUiPrefsContext from '@kobato/inkling/context/InklingUiPrefsContext'
import { useContext } from 'react'
export function useInklingLabels(): InklingLabels {
  return useContext(InklingUiPrefsContext).labels
}
