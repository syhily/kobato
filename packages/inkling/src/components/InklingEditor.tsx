import { DEFAULT_TRANSFORMERS } from '@kobato/document/markdown/transformers'
import React from 'react'

import type { InklingSurfaceProps } from './InklingSurface'

import { CORE_PLUGINS } from '../plugins/CorePlugins'
import { DefaultFeaturePlugins } from '../plugins/DefaultFeaturePlugins'
import InklingSurface from './InklingSurface'

export type InklingEditorProps = Omit<InklingSurfaceProps, 'corePlugins'> & {
  corePlugins?: InklingSurfaceProps['corePlugins']
}

const InklingEditor = ({
  children,
  markdownTransformers = DEFAULT_TRANSFORMERS,
  alignment = true,
  corePlugins = CORE_PLUGINS,
  ...props
}: InklingEditorProps) => {
  return (
    <InklingSurface
      markdownTransformers={markdownTransformers}
      alignment={alignment}
      corePlugins={corePlugins}
      {...props}
    >
      <DefaultFeaturePlugins />
      {children}
    </InklingSurface>
  )
}

export default InklingEditor
