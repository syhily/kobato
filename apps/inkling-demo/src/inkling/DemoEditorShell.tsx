import type { CardConfig } from '@kobato/document/types/host-integration-config'
import type { ExternalControlAPI } from '@kobato/inkling/plugins/ExternalControlPlugin'

import { DemoChrome, useDemoSidebar } from '@kobato/inkling-demo/components/DemoChrome'
import { fileTypes, useFileUpload } from '@kobato/inkling-demo/hooks/use-file-upload'
import { useFocusBelowCanvas } from '@kobato/inkling-demo/hooks/use-focus-below-canvas'
import { useSnippets } from '@kobato/inkling-demo/hooks/use-snippets'
import { klipyConfig, tenorConfig } from '@kobato/inkling-demo/utils/gifConfig'
import InklingComposableEditor from '@kobato/inkling/components/InklingComposableEditor'
import InklingComposerBase from '@kobato/inkling/components/InklingComposerBase'
import DEFAULT_NODES from '@kobato/inkling/nodes/DefaultNodes'
import { CORE_PLUGINS } from '@kobato/inkling/plugins/CorePlugins'
import { type ComponentProps, type ReactNode, useCallback, useRef, useState } from 'react'
const cardConfig: CardConfig = { tenor: tenorConfig ?? undefined, klipy: klipyConfig ?? undefined }

type InklingComposerNodes = ComponentProps<typeof InklingComposerBase>['nodes']

export function DemoEditorShell({
  nodes = [...DEFAULT_NODES],
  children,
}: {
  nodes?: InklingComposerNodes
  children: ReactNode
}) {
  const [editorAPI, setEditorAPI] = useState<ExternalControlAPI | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const { snippets, createSnippet, deleteSnippet } = useSnippets()
  const sidebar = useDemoSidebar()
  const { onClick } = useFocusBelowCanvas({ editorAPI, containerRef })

  const handleRegisterAPI = useCallback((api: ExternalControlAPI | null) => {
    setEditorAPI(api)
  }, [])

  return (
    <div className="inkling-lexical relative flex size-full overflow-x-hidden">
      <InklingComposerBase
        nodes={nodes}
        cardConfig={{ ...cardConfig, snippets, createSnippet, deleteSnippet }}
        fileUploader={{ useFileUpload: useFileUpload(), fileTypes }}
      >
        <div className="relative h-full grow">
          <div ref={containerRef} className="h-full overflow-auto" onClick={onClick}>
            <div className="mx-auto max-w-296 px-6 py-page-pad lg:px-0">
              <InklingComposableEditor corePlugins={CORE_PLUGINS} registerAPI={handleRegisterAPI}>
                {children}
              </InklingComposableEditor>
            </div>
          </div>
        </div>
        <DemoChrome sidebar={sidebar} />
      </InklingComposerBase>
    </div>
  )
}
