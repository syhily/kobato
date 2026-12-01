import type {
  FileUploader,
  GifSettings,
  SnippetSettings,
  LinkingSettings,
  UploadSettings,
  LibrarySettings,
  MathSettings,
  CardConfig,
} from '@kobato/document/types/host-integration-config'

import { type ErrorInfo, type ReactNode, createContext, useContext, useMemo } from 'react'
export interface InklingHostIntegrationContextValue {
  fileUploader: FileUploader
  cardConfig: CardConfig
  onError: (error: unknown, info: ErrorInfo) => void

  dragScrollContainerSelector?: string
}

export interface InklingHostEssentials {
  fileUploader: FileUploader
  onError: (error: unknown, info: ErrorInfo) => void
}
const InklingHostEssentialsContext = createContext<InklingHostEssentials>({
  fileUploader: {
    useFileUpload: () => ({ upload: () => Promise.resolve(undefined) }),
  },
  onError: () => undefined,
})
export function useInklingHostEssentials(): InklingHostEssentials {
  return useContext(InklingHostEssentialsContext)
}

const InklingGifSettingsContext = createContext<GifSettings>({})
const InklingLinkingSettingsContext = createContext<LinkingSettings>({})
const InklingSnippetSettingsContext = createContext<SnippetSettings>({})
const InklingUploadSettingsContext = createContext<UploadSettings>({})
const InklingMathSettingsContext = createContext<MathSettings>({})
const InklingLibrarySettingsContext = createContext<LibrarySettings>({})

export function useInklingGifSettings(): GifSettings {
  return useContext(InklingGifSettingsContext)
}

export function useInklingLinkingSettings(): LinkingSettings {
  return useContext(InklingLinkingSettingsContext)
}

export function useInklingSnippetSettings(): SnippetSettings {
  return useContext(InklingSnippetSettingsContext)
}

export function useInklingUploadSettings(): UploadSettings {
  return useContext(InklingUploadSettingsContext)
}

export function useInklingMathSettings(): MathSettings {
  return useContext(InklingMathSettingsContext)
}

export function useInklingLibrarySettings(): LibrarySettings {
  return useContext(InklingLibrarySettingsContext)
}

const InklingDragScrollContext = createContext<string | undefined>(undefined)

export function useInklingDragScrollContainerSelector(): string | undefined {
  return useContext(InklingDragScrollContext)
}

export function InklingHostIntegrationProvider({
  value,
  children,
}: {
  value: InklingHostIntegrationContextValue
  children: ReactNode
}) {
  const { cardConfig } = value

  const essentials = useMemo<InklingHostEssentials>(
    () => ({ fileUploader: value.fileUploader, onError: value.onError }),
    [value.fileUploader, value.onError],
  )
  const gifSettings = useMemo<GifSettings>(
    () => ({ klipy: cardConfig.klipy, tenor: cardConfig.tenor }),
    [cardConfig.klipy, cardConfig.tenor],
  )
  const linkingSettings = useMemo<LinkingSettings>(
    () => ({
      searchLinks: cardConfig.searchLinks,
      fetchAutocompleteLinks: cardConfig.fetchAutocompleteLinks,
      siteUrl: cardConfig.siteUrl,
      fetchEmbed: cardConfig.fetchEmbed,
    }),
    [cardConfig.searchLinks, cardConfig.fetchAutocompleteLinks, cardConfig.siteUrl, cardConfig.fetchEmbed],
  )
  const snippetSettings = useMemo<SnippetSettings>(
    () => ({
      snippets: cardConfig.snippets,
      createSnippet: cardConfig.createSnippet,
      deleteSnippet: cardConfig.deleteSnippet,
    }),
    [cardConfig.snippets, cardConfig.createSnippet, cardConfig.deleteSnippet],
  )
  const uploadSettings = useMemo<UploadSettings>(
    () => ({ image: cardConfig.image, pinturaConfig: cardConfig.pinturaConfig }),
    [cardConfig.image, cardConfig.pinturaConfig],
  )
  const mathSettings = useMemo<MathSettings>(() => ({ renderMath: cardConfig.renderMath }), [cardConfig.renderMath])
  const librarySettings = useMemo<LibrarySettings>(
    () => ({ imageLibrary: cardConfig.imageLibrary }),
    [cardConfig.imageLibrary],
  )

  return (
    <InklingHostEssentialsContext.Provider value={essentials}>
      <InklingGifSettingsContext.Provider value={gifSettings}>
        <InklingLinkingSettingsContext.Provider value={linkingSettings}>
          <InklingSnippetSettingsContext.Provider value={snippetSettings}>
            <InklingUploadSettingsContext.Provider value={uploadSettings}>
              <InklingMathSettingsContext.Provider value={mathSettings}>
                <InklingLibrarySettingsContext.Provider value={librarySettings}>
                  <InklingDragScrollContext.Provider value={value.dragScrollContainerSelector}>
                    {children}
                  </InklingDragScrollContext.Provider>
                </InklingLibrarySettingsContext.Provider>
              </InklingMathSettingsContext.Provider>
            </InklingUploadSettingsContext.Provider>
          </InklingSnippetSettingsContext.Provider>
        </InklingLinkingSettingsContext.Provider>
      </InklingGifSettingsContext.Provider>
    </InklingHostEssentialsContext.Provider>
  )
}
