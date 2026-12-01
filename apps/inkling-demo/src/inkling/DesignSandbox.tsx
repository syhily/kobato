import '@kobato/inkling/styles/index.css'
import AddIcon from '@kobato/inkling/assets/icons/inkling-add.svg?react'
import BoldIcon from '@kobato/inkling/assets/icons/inkling-bold.svg?react'
import AudioCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-audio.svg?react'
import BookmarkCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-bookmark.svg?react'
import ButtonCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-button.svg?react'
import CalloutCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-callout.svg?react'
import DividerCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-divider.svg?react'
import FileCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-file.svg?react'
import GalleryCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-gallery.svg?react'
import GifCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-gif.svg?react'
import HeaderCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-header.svg?react'
import HtmlCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-html.svg?react'
import ImageCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-image.svg?react'
import NftCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-nft.svg?react'
import SnippetCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-snippet.svg?react'
import ToggleCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-toggle.svg?react'
import TwitterCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-twitter.svg?react'
import VideoCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-video.svg?react'
import GalleryPlaceholderIcon from '@kobato/inkling/assets/icons/inkling-gallery-placeholder.svg?react'
import HeadingTwoIcon from '@kobato/inkling/assets/icons/inkling-heading-2.svg?react'
import HeadingThreeIcon from '@kobato/inkling/assets/icons/inkling-heading-3.svg?react'
import ImgFullIcon from '@kobato/inkling/assets/icons/inkling-img-full.svg?react'
import ImgPlaceholderIcon from '@kobato/inkling/assets/icons/inkling-img-placeholder.svg?react'
import ImgRegularIcon from '@kobato/inkling/assets/icons/inkling-img-regular.svg?react'
import ImgWideIcon from '@kobato/inkling/assets/icons/inkling-img-wide.svg?react'
import ItalicIcon from '@kobato/inkling/assets/icons/inkling-italic.svg?react'
import LinkIcon from '@kobato/inkling/assets/icons/inkling-link.svg?react'
import QuoteIcon from '@kobato/inkling/assets/icons/inkling-quote.svg?react'
import ReplaceIcon from '@kobato/inkling/assets/icons/inkling-replace.svg?react'
import SnippetIcon from '@kobato/inkling/assets/icons/inkling-snippet.svg?react'
import PlusIcon from '@kobato/inkling/assets/icons/plus.svg?react'
import { type ComponentType, type SVGProps, type MouseEvent, useState } from 'react'
function ComponentTitle({ label }: { label: string }) {
  return <h3 className="mt-20 mb-4 text-xl font-bold first-of-type:mt-8">{label}</h3>
}

function ToolbarItem({ label, Icon }: { label: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }) {
  return (
    <li aria-label={label} className="m-0 flex p-0">
      <div className="flex size-9 items-center justify-center">
        <Icon className="fill-white" />
      </div>
    </li>
  )
}

function ToolbarSeparator() {
  return <li className="m-0 mx-1 h-5 w-px bg-grey-900"></li>
}

function TextToolbar() {
  return (
    <div className="max-w-fit">
      <ul className="m-0 flex items-center justify-evenly rounded bg-black px-1 py-0 font-sans text-md font-normal text-white">
        <ToolbarItem Icon={BoldIcon} label="Format text as bold" />
        <ToolbarItem Icon={ItalicIcon} label="Format text as italics" />
        <ToolbarItem Icon={HeadingTwoIcon} label="Toggle heading 1" />
        <ToolbarItem Icon={HeadingThreeIcon} label="Toggle heading 2" />
        <ToolbarSeparator />
        <ToolbarItem Icon={QuoteIcon} label="Toggle blockquote" />
        <ToolbarItem Icon={LinkIcon} label="Insert link" />
        <ToolbarSeparator />
        <ToolbarItem Icon={SnippetIcon} label="Save as snippet" />
      </ul>
    </div>
  )
}

function ImageToolbar() {
  return (
    <div className="max-w-fit">
      <ul className="m-0 flex items-center justify-evenly rounded bg-black px-1 py-0 font-sans text-md font-normal text-white">
        <ToolbarItem Icon={ImgRegularIcon} label="Set image to regular" />
        <ToolbarItem Icon={ImgWideIcon} label="Set image to wide" />
        <ToolbarItem Icon={ImgFullIcon} label="Set image to full" />
        <ToolbarSeparator />
        <ToolbarItem Icon={LinkIcon} label="Insert link" />
        <ToolbarItem Icon={ReplaceIcon} label="Replace image" />
        <ToolbarSeparator />
        <ToolbarItem Icon={SnippetIcon} label="Save as snippet" />
      </ul>
    </div>
  )
}

function GalleryToolbar() {
  return (
    <div className="max-w-fit">
      <ul className="m-0 flex items-center justify-evenly rounded bg-black px-1 py-0 font-sans text-md font-normal text-white">
        <ToolbarItem Icon={AddIcon} label="Add image" />
        <ToolbarSeparator />
        <ToolbarItem Icon={SnippetIcon} label="Save as snippet" />
      </ul>
    </div>
  )
}

function PlusButton() {
  return (
    <button
      aria-label="Add a card"
      className="group relative flex size-7 cursor-pointer items-center justify-center rounded-full border border-grey bg-white transition-all ease-linear hover:border-grey-900 md:size-9"
      type="button"
    >
      <PlusIcon className="size-4 stroke-grey-800 stroke-2 group-hover:stroke-grey-900" />
    </button>
  )
}

function CardMenuSection({ label }: { label: string }) {
  return (
    <div className="mb-2 flex shrink-0 flex-col justify-center px-4 pt-3 text-2xs font-medium tracking-caps text-grey uppercase">
      {label}
    </div>
  )
}

function CardMenuItem({
  label,
  desc,
  Icon,
}: {
  label: string
  desc: string
  Icon: ComponentType<SVGProps<SVGSVGElement>>
}) {
  return (
    <div className="flex cursor-pointer flex-row items-center border border-transparent px-4 py-2 text-grey-800 hover:bg-grey-100">
      <div className="flex items-center">
        <Icon className="size-7" />
      </div>
      <div className="flex flex-col">
        <div className="m-0 ml-4 truncate text-ui-sm leading-row font-normal tracking-label text-grey-900">{label}</div>
        <div className="m-0 ml-4 truncate text-2xs leading-row font-normal tracking-label text-grey">{desc}</div>
      </div>
    </div>
  )
}

function CardSnippetItem({ label, Icon }: { label: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }) {
  return (
    <div className="flex cursor-pointer flex-row items-center border border-transparent px-4 py-2 text-grey-800 hover:bg-grey-100">
      <div className="flex items-center">
        <Icon className="size-7" />
      </div>
      <div className="flex flex-col">
        <div className="m-0 ml-4 truncate text-ui-sm leading-row font-normal tracking-label text-grey-900">{label}</div>
      </div>
    </div>
  )
}

function CardMenu() {
  return (
    <div className="z-9999999 m-0 mb-3 max-h-sandbox-menu w-sandbox-menu flex-col overflow-y-auto rounded-lg bg-white bg-clip-padding p-0 text-sm shadow">
      <CardMenuSection label="Primary" />
      <CardMenuItem desc="Upload, or embed with /image [url]" Icon={ImageCardIcon} label="Image" />
      <CardMenuItem desc="Insert a raw HTML card" Icon={HtmlCardIcon} label="HTML" />
      <CardMenuItem desc="Create an image gallery" Icon={GalleryCardIcon} label="Gallery" />
      <CardMenuItem desc="Insert a dividing line" Icon={DividerCardIcon} label="Divider" />
      <CardMenuItem desc="Embed a link as a visual bookmark" Icon={BookmarkCardIcon} label="Bookmark" />
      <CardMenuItem desc="Add a button to your post" Icon={ButtonCardIcon} label="Button" />
      <CardMenuItem desc="Info boxes that stand out" Icon={CalloutCardIcon} label="Callout" />
      <CardMenuItem desc="Search and embed gifs" Icon={GifCardIcon} label="GIF" />
      <CardMenuItem desc="Add collapsible content" Icon={ToggleCardIcon} label="Toggle" />
      <CardMenuItem desc="Upload and play a video" Icon={VideoCardIcon} label="Video" />
      <CardMenuItem desc="Upload and play an audio file" Icon={AudioCardIcon} label="Audio" />
      <CardMenuItem desc="Upload a downloadable file" Icon={FileCardIcon} label="File" />
      <CardMenuItem desc="Add a bold section header" Icon={HeaderCardIcon} label="Header" />
      <CardMenuSection label="Embed" />
      <CardMenuItem desc="/twitter [tweet url]" Icon={TwitterCardIcon} label="Twitter" />
      <CardMenuItem desc="/nft [opensea url]" Icon={NftCardIcon} label="NFT" />
      <CardMenuSection label="Snippets" />
      <CardSnippetItem Icon={SnippetCardIcon} label="A random snippet" />
    </div>
  )
}

function DividerCard() {
  return (
    <div>
      <hr className="block h-px border-0 border-t border-grey-300" />
    </div>
  )
}

function CodeBlock() {
  return (
    <div className="border-2 border-green">
      <div className="rounded bg-grey-50 px-3 py-2">
        <textarea className="w-full resize-none bg-grey-50 font-mono text-body" />
      </div>
      <CaptionEditor placeholder="Type caption for code block (optional)" />
    </div>
  )
}

function MediaPlaceholder({ desc, Icon }: { desc: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }) {
  return (
    <div className="relative">
      <figure className="cursor-pointer border border-transparent">
        <div className="relative flex h-100 items-center justify-center border border-grey-100 bg-grey-50 before:pb-media-ratio">
          <button className="group flex flex-col items-center justify-center p-20" type="button">
            <Icon className="size-32 opacity-80 transition-all ease-linear group-hover:scale-105 group-hover:opacity-100" />
            <p className="mt-4 text-sm font-normal text-grey-700 group-hover:text-grey-800">{desc}</p>
          </button>
        </div>
      </figure>
      <form>
        <input accept="image/*" hidden={true} name="image" type="file" />
      </form>
    </div>
  )
}

function CaptionEditor({ placeholder }: { placeholder: string }) {
  return (
    <input
      className="not-inkling-prose w-full p-2 text-center font-sans text-sm font-normal tracking-wide text-grey-900"
      placeholder={placeholder}
    />
  )
}

function ImageCard() {
  const [isActive, setActive] = useState(false)
  const [altText, setAltText] = useState(false)

  const toggleActive = () => {
    setActive(!isActive)
  }

  const toggleAltText = (e: MouseEvent) => {
    e.stopPropagation()
    setAltText(!altText)
  }

  if (isActive) {
    return (
      <div className="border border-transparent ring-2 ring-green" onClick={toggleActive}>
        <MediaPlaceholder desc="Click to select an image" Icon={ImgPlaceholderIcon} />
        <CaptionEditor placeholder="Type caption for image (optional)" />
        <button
          className={`absolute right-0 bottom-0 m-3 cursor-pointer rounded border px-1 text-ui-sm leading-7 font-normal tracking-wide transition-all duration-100 ${altText ? 'border-green bg-green text-white' : 'border-grey text-grey'} `}
          type="button"
          onClick={(e) => toggleAltText(e)}
        >
          Alt
        </button>
      </div>
    )
  }
  return (
    <div className="border border-transparent hover:ring-1 hover:ring-green" onClick={toggleActive}>
      <MediaPlaceholder desc="Click to select an image" Icon={ImgPlaceholderIcon} />
    </div>
  )
}

function GalleryCard() {
  return (
    <div className="border-2 border-green">
      <MediaPlaceholder desc="Click to select up to 9 images" Icon={GalleryPlaceholderIcon} />
      <CaptionEditor placeholder="Type caption for gallery (optional)" />
    </div>
  )
}

const DesignSandbox = () => {
  return (
    <div className="inkling-lexical">
      <ComponentTitle label="Text toolbar" />
      <TextToolbar />

      <ComponentTitle label="Image toolbar" />
      <ImageToolbar />

      <ComponentTitle label="Gallery toolbar" />
      <GalleryToolbar />

      <ComponentTitle label="Plus menu" />
      <PlusButton />

      <ComponentTitle label="Card menu" />
      <CardMenu />

      <ComponentTitle label="Divider card" />
      <div className="relative max-w-296">
        <DividerCard />
      </div>

      <ComponentTitle label="Code block" />
      <div className="relative max-w-296">
        <CodeBlock />
      </div>

      <ComponentTitle label="Image card" />
      <div className="relative max-w-296">
        <ImageCard />
      </div>

      <ComponentTitle label="Gallery card" />
      <div className="relative max-w-sandbox-measure">
        <GalleryCard />
      </div>
    </div>
  )
}

export default DesignSandbox
