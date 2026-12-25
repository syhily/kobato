import { createCn, fromTheme, mergeConfigs } from 'cn/config'

const TEXT_SIZE_TOKENS = ['caption', 'micro', 'nano', 'md', 'post-title', 'toc-toggle', 'toc-link'] as const

export const cn = createCn((config) => {
  const merged = mergeConfigs(config, {
    extend: {
      theme: {
        text: [...TEXT_SIZE_TOKENS],
        shadow: [
          'card',
          'focus',
          'like-active',
          'like-hover',
          'modal',
          'popover',
          'popup-close',
          'toc-toggle',
          'tooltip',
        ],
        leading: ['badge', 'body', 'copy', 'tooltip', 'toc'],
        tracking: ['otp'],
        ease: ['out-expo', 'pop'],
        container: ['admin', 'dialog-viewport', 'popup-sm', 'popup-md', 'popup-lg', 'tooltip'],
        z: ['toc-backdrop', 'toc-drawer', 'aside-drawer', 'floating', 'modal', 'nav-splash', 'popup', 'tooltip'],
      },
      classGroups: {
        z: [{ z: [fromTheme('z')] }],
        'transition-helper': [
          'transition-interactive',
          'transition-interactive-bg',
          'transition-filter',
          'transition-field',
        ],
      },
      conflictingClassGroups: {
        'transition-helper': ['transition'],
        transition: ['transition-helper'],
      },
    },
  })
  return {
    ...merged,
    conflictingClassGroups: {
      ...merged.conflictingClassGroups,
      'font-size': (merged.conflictingClassGroups['font-size'] ?? []).filter((group) => group !== 'leading'),
    },
  }
})
