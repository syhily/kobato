import type { EditorThemeClasses } from 'lexical'

export interface InklingThemeClasses extends EditorThemeClasses {
  atLink?: string
  atLinkIcon?: string
  atLinkSearch?: string
  tk?: string
  tkHighlighted?: string
}

export type InklingCustomThemeKey = 'atLink' | 'atLinkIcon' | 'atLinkSearch' | 'tk' | 'tkHighlighted'

export function themeClassList(theme: EditorThemeClasses, key: InklingCustomThemeKey): string[] {
  const value: unknown = Reflect.get(theme, key)
  return (typeof value === 'string' ? value : '').split(' ').filter(Boolean)
}
