import {
  type CardConfig,
  CORE_PLUGINS,
  type ExternalControlAPI,
  InklingComposableEditor,
  InklingComposer,
} from '@kobato/inkling'
import { type ComponentProps, type ReactNode, useCallback, useRef, useState } from 'react'

import { DemoChrome, useDemoSidebar } from '@/components/DemoChrome'
import { fileTypes, useFileUpload } from '@/hooks/use-file-upload'
import { useFocusBelowCanvas } from '@/hooks/use-focus-below-canvas'
import { useSnippets } from '@/hooks/use-snippets'
import { klipyConfig, tenorConfig } from '@/utils/gifConfig'
const cardConfig: CardConfig = {
  tenor: tenorConfig ?? undefined,
  klipy: klipyConfig ?? undefined,
}

type InklingComposerNodes = ComponentProps<typeof InklingComposer>['nodes']

export function DemoEditorShell({ nodes, children }: { nodes?: InklingComposerNodes; children: ReactNode }) {
  const [editorAPI, setEditorAPI] = useState<ExternalControlAPI | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const { snippets, createSnippet, deleteSnippet } = useSnippets()
  const sidebar = useDemoSidebar()
  const { onClick } = useFocusBelowCanvas({ editorAPI, containerRef })

  const handleRegisterAPI = useCallback((api: ExternalControlAPI | null) => {
    setEditorAPI(api)
  }, [])

  return (
    <div className="inkling-lexical top">
      <InklingComposer
        {...(nodes ? { nodes } : {})}
        cardConfig={{ ...cardConfig, snippets, createSnippet, deleteSnippet }}
        fileUploader={{ useFileUpload: useFileUpload(), fileTypes }}
      >
        <div className="relative h-full grow">
          <div ref={containerRef} className="h-full overflow-auto" onClick={onClick}>
            <div className="mx-auto max-w-[740px] px-6 py-[15vmin] lg:px-0">
              <InklingComposableEditor corePlugins={CORE_PLUGINS} registerAPI={handleRegisterAPI}>
                {children}
              </InklingComposableEditor>
            </div>
          </div>
        </div>
        <DemoChrome sidebar={sidebar} />
      </InklingComposer>
    </div>
  )
}
