import type { SetURLSearchParams } from 'react-router'

import EyeClosedIcon from '@kobato/inkling-demo/assets/icons/eye-closed.svg?react'
import EyeOpenIcon from '@kobato/inkling-demo/assets/icons/eye-open.svg?react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $createParagraphNode, $getRoot } from 'lexical'
import { useState } from 'react'
interface InitialContentToggleProps {
  defaultContent: string
  setTitle: (title: string) => void
  searchParams: URLSearchParams
  setSearchParams: SetURLSearchParams
}

const InitialContentToggle = ({
  defaultContent,
  setTitle,
  searchParams,
  setSearchParams,
}: InitialContentToggleProps) => {
  const [editor] = useLexicalComposerContext()
  const [isOn, setIsOn] = useState(searchParams.get('content') !== 'false')

  const toggle = () => {
    if (!isOn) {
      const editorState = editor.parseEditorState(defaultContent)
      editor.setEditorState(editorState)
      setTitle('Meet the Inkling editor.')
      searchParams.delete('content')
      setSearchParams(searchParams)
    }
    if (isOn) {
      editor.update(() => {
        const root = $getRoot()
        const paragraph = $createParagraphNode()
        root.clear()
        root.append(paragraph)
        paragraph.select()
      })
      setTitle('')
      searchParams.set('content', 'false')
      setSearchParams(searchParams)
    }
    setIsOn(!isOn)
  }

  return (
    <>
      <button
        className="absolute top-4 right-6 z-20 block h-switch-track-y w-switch-track-x cursor-pointer rounded-full bg-black transition-all ease-in-out"
        type="button"
        onClick={toggle}
      >
        <EyeOpenIcon className="absolute top-switch-glyph left-1.5 size-3 text-white" />
        <EyeClosedIcon className="absolute top-switch-glyph right-1.5 size-3 text-white" />
        <div
          className={`absolute top-0.5 size-switch-knob rounded-full bg-white transition-all ease-in-out ${isOn ? 'left-switch-travel' : 'left-0.5'}`}
        ></div>
      </button>
    </>
  )
}

export default InitialContentToggle
