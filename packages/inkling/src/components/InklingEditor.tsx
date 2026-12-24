import type { InklingSurfaceProps } from '@kobato/inkling/components/InklingSurface'

import { DEFAULT_TRANSFORMERS } from '@kobato/document/markdown/transformers'
import InklingSurface from '@kobato/inkling/components/InklingSurface'
import { CORE_PLUGINS } from '@kobato/inkling/plugins/CorePlugins'
import { DefaultFeaturePlugins } from '@kobato/inkling/plugins/DefaultFeaturePlugins'
import React from 'react'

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
