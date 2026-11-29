import PlusCardMenuPlugin from '@kobato/inkling/plugins/PlusCardMenuPlugin'
import SlashCardMenuPlugin from '@kobato/inkling/plugins/SlashCardMenuPlugin'

export const CardMenuPlugin = () => {
  return (
    <>
      <PlusCardMenuPlugin />
      <SlashCardMenuPlugin />
    </>
  )
}

export default CardMenuPlugin
