import type { EditorThemeClasses } from 'lexical'

export type InklingCustomThemeKey = 'atLink' | 'atLinkIcon' | 'atLinkSearch' | 'tk' | 'tkHighlighted'

export function themeClassList(theme: EditorThemeClasses, key: InklingCustomThemeKey): string[] {
  const value: unknown = theme[key]
  return (typeof value === 'string' ? value : '').split(' ').filter(Boolean)
}
