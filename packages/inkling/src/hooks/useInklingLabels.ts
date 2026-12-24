import { useContext } from 'react'

import type { InklingLabels } from '../labels/inkling-labels'

import InklingUiPrefsContext from '../context/InklingUiPrefsContext'
export function useInklingLabels(): InklingLabels {
  return useContext(InklingUiPrefsContext).labels
}
