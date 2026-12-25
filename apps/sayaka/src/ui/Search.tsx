import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { IconButtonContent } from '@kobato/sdk/document/ui/icon-button-content'
import { Input } from '@kobato/sdk/document/ui/input'
import { SearchIcon } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Form, useNavigate, type NavigateFunction } from 'react-router'

import { PublicButton } from '@/ui/design/components/PublicButton'
import { LazyPopup as Popup } from '@/ui/widgets/LazyPopup'

const sidebarSearchInputClass = cn(
  'relative block w-full',
  'rounded-sm border-0 px-4 py-2',
  'bg-surface',
  'transition-colors',
  'hover:border-border-strong focus:border-border-strong',
  'focus:shadow-none focus:outline-0',
)

function navigateToSearch(navigate: NavigateFunction, form: HTMLFormElement): boolean {
  const qEntry = new FormData(form).get('q')
  const q = typeof qEntry === 'string' ? qEntry.trim() : ''
  if (!q) {
    return false
  }
  void navigate(`/search/${encodeURIComponent(q)}`)
  return true
}

export function SearchBar() {
  const navigate = useNavigate()
  const { t } = useI18n()
  return (
    <div id="search" className="mb-10">
      <Form
        method="get"
        action="/search"
        onSubmit={(e) => {
          e.preventDefault()
          navigateToSearch(navigate, e.currentTarget)
        }}
      >
        <label htmlFor="sidebar-search-input" className="sr-only">
          {t('public.search.label')}
        </label>
        <input
          id="sidebar-search-input"
          type="search"
          className={sidebarSearchInputClass}
          placeholder={t('public.search.placeholder')}
          name="q"
          required
          enterKeyHint="search"
          aria-label={t('public.search.label')}
        />
      </Form>
    </div>
  )
}

export function SearchIconButton() {
  const [open, setOpen] = useState(false)
  const { t } = useI18n()
  const handleClose = useCallback(() => setOpen(false), [])

  return (
    <>
      <PublicButton
        tone="dark"
        size="icon-sm"
        shape="circle"
        title={t('public.search.title')}
        aria-label={t('public.search.open')}
        onClick={() => setOpen(true)}
      >
        <IconButtonContent>
          <SearchIcon size="1em" aria-hidden className="m-[28%]" />
        </IconButtonContent>
      </PublicButton>
      <SearchPopup open={open} onClose={handleClose} />
    </>
  )
}

interface SearchPopupProps {
  open: boolean
  onClose: () => void
}

function SearchPopup({ open, onClose }: SearchPopupProps) {
  const navigate = useNavigate()
  const { t } = useI18n()
  return (
    <Popup open={open} onClose={onClose} size="md" initialFocus="dialog" aria-label={t('public.search.popupTitle')}>
      <Form
        className="text-center"
        method="get"
        action="/search"
        onSubmit={(e) => {
          e.preventDefault()
          if (navigateToSearch(navigate, e.currentTarget)) {
            onClose()
          }
        }}
      >
        <div className="p-4 md:px-12 md:py-8">
          <div className="mx-auto max-w-sm">
            <div className="mb-4 md:mb-6">
              <Input
                type="search"
                name="q"
                required
                enterKeyHint="search"
                size="lg"
                placeholder={t('public.search.inputPlaceholder')}
                aria-label={t('public.search.popupTitle')}
                className="bg-canvas text-center"
              />
            </div>
            <Button type="submit" variant="default" size="lg" className="block w-full">
              {t('public.search.title')}
            </Button>
          </div>
        </div>
      </Form>
    </Popup>
  )
}
