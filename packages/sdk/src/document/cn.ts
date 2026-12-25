import { createCn } from 'cn/config'

const TEXT_SIZE_TOKENS = ['caption', 'micro', 'nano', 'md', 'post-title', 'toc-toggle', 'toc-link'] as const

export const cn = createCn({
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
    },
    classGroups: {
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
