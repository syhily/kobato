import type { ComponentType, SVGProps } from 'react'

export type TelemetryHandler = (eventName: string, props: Record<string, unknown>) => void

export interface PinturaConfig {
  jsUrl?: string
  cssUrl?: string
  locale?: Record<string, string>
}

export interface ListOptionItem {
  label: string
  value: string | null
  Icon: ComponentType<SVGProps<SVGSVGElement>>
  highlight: boolean
  type: string
  metaText?: string
  MetaIcon?: ComponentType<SVGProps<SVGSVGElement>>
  metaIconTitle?: string
}

export interface SearchResult {
  label: string
  items: Array<{
    title: string
    url: string
    Icon?: ComponentType<SVGProps<SVGSVGElement>>
    metaText?: string
    MetaIcon?: ComponentType<SVGProps<SVGSVGElement>>
    metaIconTitle?: string
  }>
}

export interface SnippetDataset {
  name: string
  value: string
}

export interface FileUploader {
  useFileUpload: (type: 'image' | 'video' | 'audio' | 'file' | 'mediaThumbnail') => {
    isLoading?: boolean
    progress?: number
    upload: (
      files: FileList | File[],
      options?: { formData?: Record<string, string>; resumeKey?: string },
    ) => Promise<Array<{ url?: string; fileName?: string }> | undefined>
    errors?: Error[]
  }
  fileTypes?: {
    image?: { mimeTypes: string[] }
    video?: { mimeTypes: string[] }
    audio?: { mimeTypes: string[] }
    file?: { mimeTypes: string[] }
  }
}

export type FileUploaderInput = Partial<FileUploader> | Record<string, unknown>
export interface GifSettings {
  klipy?: { apiKey?: string; contentFilter?: string }
  tenor?: { googleApiKey?: string; contentFilter?: string }
}

export interface SnippetItem {
  name: string
  value: string
}

export interface SnippetSettings {
  snippets?: SnippetItem[]
  createSnippet?: (args: SnippetItem) => void | Promise<void>
  deleteSnippet?: (args: SnippetItem) => void | Promise<void>
}

export interface BookmarkEmbedOptions {
  type: 'bookmark'
}

export interface BookmarkEmbedResponse {
  url: string
  metadata: {
    author: string
    icon: string
    title: string
    description: string
    publisher: string
    thumbnail: string
  }
}

export interface LinkingSettings {
  searchLinks?: (term?: string) => Promise<SearchResult[] | undefined>
  fetchAutocompleteLinks?: () => Promise<ListOptionItem[] | undefined>
  siteUrl?: string
  fetchEmbed?: (href: string, options: BookmarkEmbedOptions) => Promise<BookmarkEmbedResponse | undefined>
}

export interface UploadSettings {
  image?: { allowedWidths?: string[] }
  pinturaConfig?: PinturaConfig
}

export interface LibraryImageItem {
  src: string

  alt?: string
  width?: number | null
  height?: number | null
  thumbhash?: string
  storagePath?: string
  imageId?: string
}

export interface ImageLibrarySettings {
  search: (query: string) => Promise<LibraryImageItem[] | undefined>

  upload?: () => Promise<LibraryImageItem | undefined>
}
export interface LibrarySettings {
  imageLibrary?: ImageLibrarySettings
}

export interface MathSettings {
  renderMath?: (args: { tex: string; display: boolean }) => Promise<{ mathml?: string; svg?: string; error?: string }>
}

export interface TelemetrySettings {
  telemetry?: TelemetryHandler
}

export interface CardConfig
  extends
    GifSettings,
    LinkingSettings,
    SnippetSettings,
    UploadSettings,
    MathSettings,
    LibrarySettings,
    TelemetrySettings {}
