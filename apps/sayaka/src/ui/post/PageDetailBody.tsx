import type { DetailPageComments } from '@kobato/api/contracts/public/comments'
import type { CommentFormUser, DetailPageShell, DraftMarker } from '@kobato/api/floor/catalog/model'
import type { MarkdownHeading } from '@kobato/api/floor/lexical/headings'

import { useMusicPlayers } from '@kobato/sdk/cards/use-music-players'
import { useSiteIdentity } from '@kobato/sdk/document/blog-settings-context'
import { InklingHostBridge } from '@kobato/sdk/document/InklingHostBridge'
import { Image } from '@kobato/sdk/document/ui/image'
import { type ReactNode, useRef } from 'react'

import { Footer } from '@/ui/chrome/Footer'
import { DetailBodyChrome } from '@/ui/post/DetailBodyChrome'
import { useCodeCopyButtons } from '@/ui/post/use-code-copy-buttons'
import { useFootnotePreviews } from '@/ui/post/use-footnote-previews'
import { useMediumZoom } from '@/ui/post/use-medium-zoom'
import { useThumbhashHydration } from '@/ui/post/use-thumbhash-hydration'

export interface PageDetailBodyProps {
  page: DetailPageShell
  headings: MarkdownHeading[]
  bodyHtml: string
  draftMarker?: DraftMarker
  likes: number
  commentKey: string
  commentsPromise: Promise<DetailPageComments>
  webmentions?: ReactNode
  currentUser?: CommentFormUser
  mode?: 'admin' | 'public'
  children?: ReactNode
}

export function PageDetailBody(props: PageDetailBodyProps) {
  return (
    <InklingHostBridge>
      <PageDetailBodyContent {...props} />
    </InklingHostBridge>
  )
}

function PageDetailBodyContent({
  page,
  headings,
  bodyHtml,
  draftMarker = null,
  likes,
  commentKey,
  commentsPromise,
  webmentions,
  currentUser,
  mode,
  children,
}: PageDetailBodyProps) {
  const config = useSiteIdentity()
  const postContentRef = useRef<HTMLDivElement>(null)
  useMediumZoom(postContentRef, bodyHtml)
  useThumbhashHydration(postContentRef, bodyHtml)
  useCodeCopyButtons(postContentRef, bodyHtml)
  useMusicPlayers(postContentRef, bodyHtml)
  useFootnotePreviews(postContentRef, bodyHtml)

  return (
    <div className="flex flex-wrap">
      <div className="box-border w-full max-w-full min-w-0 shrink-0 px-3 xl:w-2/3">
        <div className="relative p-4 md:p-12">
          <DetailBodyChrome
            siteIdentity={config}
            title={page.title}
            date={page.date}
            updated={page.updated}
            showUpdated={page.showUpdated}
            headings={headings}
            toc={page.toc}
            likes={likes}
            permalink={page.permalink}
            commentKey={commentKey}
            commentsPromise={commentsPromise}
            webmentions={webmentions}
            currentUser={currentUser}
            comments={page.comments}
            mode={mode}
            editHref={mode === 'admin' ? `/editor/page/${page.id}` : undefined}
            draftMarker={draftMarker}
            postContentRef={postContentRef}
            bodyHtml={bodyHtml}
            contentLanguage={page.contentLanguage}
            metaClassName="mt-3 mb-4"
            contentWrapperClassName="mt-4 xl:mt-6"
          >
            {children}
          </DetailBodyChrome>
        </div>
        <Footer />
      </div>
      <div className="sticky top-0 z-(--z-aside-drawer) box-border hidden h-screen w-full max-w-full shrink-0 xl:block xl:w-1/3">
        <Image
          src={page.cover}
          alt={page.title}
          width={page.coverWidth ?? 800}
          height={page.coverHeight ?? 1200}
          thumbhash={page.coverThumbhash}
          loading="eager"
          sizes="(max-width: 1280px) 100vw, 33vw"
          fill
          fit="cover"
          block
        />
      </div>
    </div>
  )
}
