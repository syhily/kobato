import React from 'react'

import type { InklingComposableEditorProps } from './InklingComposableEditor'

import { SharedEditorStateContext } from '../context/SharedEditorStateContext'
import InklingComposableEditor from './InklingComposableEditor'

export type InklingSurfaceProps = InklingComposableEditorProps

const InklingSurface = ({ onChange, children, ...props }: InklingSurfaceProps) => {
  return (
    <SharedEditorStateContext onChange={onChange}>
      <InklingComposableEditor {...props}>{children}</InklingComposableEditor>
    </SharedEditorStateContext>
  )
}

export default InklingSurface
