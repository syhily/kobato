import type { InklingSurfaceProps } from '@kobato/inkling-internal/components/InklingSurface'

import InklingSurface from '@kobato/inkling-internal/components/InklingSurface'
import { DEFAULT_TRANSFORMERS } from '@kobato/inkling-internal/markdown/transformers'
import { CORE_PLUGINS } from '@kobato/inkling-internal/plugins/CorePlugins'
import { DefaultFeaturePlugins } from '@kobato/inkling-internal/plugins/DefaultFeaturePlugins'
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
