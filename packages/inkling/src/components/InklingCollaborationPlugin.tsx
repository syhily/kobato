import type { LexicalProviderFactory } from '@kobato/inkling/context/InklingCollaborationContext'
import type { InitialEditorStateType } from 'lexical'

import { CollaborationPlugin } from '@lexical/react/LexicalCollaborationPlugin'

interface InklingCollaborationPluginProps {
  initialEditorState?: InitialEditorStateType
  providerFactory: LexicalProviderFactory
  username?: string
}

export default function InklingCollaborationPlugin({
  initialEditorState,
  providerFactory,
  username,
}: InklingCollaborationPluginProps) {
  return (
    <CollaborationPlugin
      id="main"
      initialEditorState={initialEditorState}
      providerFactory={providerFactory}
      shouldBootstrap={true}
      username={username}
    />
  )
}

interface NestedInklingCollaborationPluginProps {
  id: string
  initialEditorState?: InitialEditorStateType
  providerFactory: LexicalProviderFactory
}

export function NestedInklingCollaborationPlugin({
  id,
  initialEditorState,
  providerFactory,
}: NestedInklingCollaborationPluginProps) {
  return (
    <CollaborationPlugin
      id={id}
      initialEditorState={initialEditorState}
      providerFactory={providerFactory}
      shouldBootstrap={true}
    />
  )
}
