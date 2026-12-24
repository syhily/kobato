import type { MarkdownHeading } from '@kobato/api/floor/lexical/headings'
import type { TocOpts } from '@kobato/api/floor/lexical/toc'

import { generateToC } from '@kobato/api/floor/lexical/toc'
import { useSeoSettingsOptional } from '@kobato/sdk/document/blog-settings-context'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { transitions } from '@kobato/sdk/document/motion'
import {
  EagerAnimatePresence,
  EagerMotionButton,
  EagerMotionDiv,
  EagerMotionSpan,
} from '@kobato/sdk/document/motion-elements'
import { ChevronLeftIcon } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import { TocItems } from '@/ui/post/TocItems'

const DEFAULT_TOC_CONFIG = {
  maxHeadingLevel: 4,
  minHeadingLevel: 2,
} satisfies TocOpts

export interface TableOfContentsProps {
  headings: MarkdownHeading[]
  toc?: 'enabled' | 'disabled'
}

export function TableOfContents({ headings, toc = 'disabled' }: TableOfContentsProps) {
  const { t } = useI18n()
  const seo = useSeoSettingsOptional()
  const generateTocConfig = toc === 'enabled' ? (seo?.toc ?? DEFAULT_TOC_CONFIG) : false
  const items = generateToC(headings, generateTocConfig)
  const [visible, setVisible] = useState(false)

  const onToggle = useCallback(() => setVisible((prev) => !prev), [])

  useEffect(() => {
    return () => {
      if (typeof document === 'undefined') {
        return
      }
      document.body.style.overflow = ''
      document.body.style.paddingRight = ''
    }
  }, [])

  useEffect(() => {
    if (typeof document === 'undefined' || !visible) {
      return
    }
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth
    document.body.style.overflow = 'hidden'
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`
    }
    return () => {
      document.body.style.overflow = ''
      document.body.style.paddingRight = ''
    }
  }, [visible])

  if (items.length === 0) {
    return null
  }

  return (
    <>
      <EagerMotionButton
        type="button"
        className={cn(
          'fixed inset-y-0 right-0 z-(--z-toc-toggle-open) my-auto flex cursor-pointer items-center justify-center',
          'rounded-full border border-line text-toc-toggle leading-none text-ink-3 shadow-toc-toggle',
          'transition-colors duration-500',
          'bg-canvas/90 hover:bg-surface',
          visible ? 'bg-surface' : 'bg-canvas/90',
        )}
        animate={{
          width: visible ? 50 : 100,
          height: visible ? 50 : 100,
          marginRight: visible ? -25 : -80,
          x: visible ? -280 : 0,
        }}
        whileHover={{
          width: visible ? 64 : 120,
          height: visible ? 64 : 120,
          marginRight: visible ? -32 : -80,
          x: visible ? -280 : -20,
        }}
        transition={transitions.drawer}
        aria-label={visible ? t('public.posts.tocClose') : t('public.posts.tocOpen')}
        aria-expanded={visible}
        onClick={onToggle}
      >
        <EagerMotionSpan
          className="inline-flex"
          animate={{
            x: visible ? 0 : '-2.0875rem',
            rotate: visible ? 180 : 0,
          }}
          transition={transitions.drawer}
          aria-hidden
        >
          <ChevronLeftIcon className="text-md" size="1em" />
        </EagerMotionSpan>
      </EagerMotionButton>

      <EagerMotionDiv
        className="fixed inset-y-0 right-0 z-(--z-toc-drawer-open) h-full w-toc-drawer border-l border-line bg-surface font-normal"
        initial={false}
        animate={{ x: visible ? 0 : '100%' }}
        transition={transitions.drawer}
        inert={!visible}
        aria-hidden={!visible}
        tabIndex={visible ? undefined : -1}
      >
        <div className="absolute inset-y-0 -right-12 left-0 overflow-x-hidden overflow-y-auto overscroll-contain">
          <div className="mr-12 pt-11.5">
            <h2 className="w-full px-10 text-left text-toc-title leading-toc-title font-bold text-ink-1">
              {t('public.posts.tocLabel')}
            </h2>
            <div className="pt-8">
              <TocItems items={items} tabIndex={visible ? 0 : -1} />
            </div>
          </div>
        </div>
      </EagerMotionDiv>

      <EagerAnimatePresence>
        {visible && (
          <EagerMotionDiv
            key="toc-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={transitions.fade}
            className="fixed inset-0 z-(--z-toc-backdrop) bg-scrim"
            onClick={() => setVisible(false)}
          />
        )}
      </EagerAnimatePresence>
    </>
  )
}
