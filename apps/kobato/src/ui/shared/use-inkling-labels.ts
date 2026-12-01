import type { KobatoInklingLabelKey } from '@kobato/api/floor/i18n/inkling-labels/en-US'
import type { InklingHostMenuLabelKey, InklingLabels, InklingLabelsInput } from '@kobato/inkling/labels/inkling-labels'

import { useDocumentLabels } from '@/ui/design/lib/use-document-labels'

type AssertInklingLabelKeys<T extends keyof InklingLabels | InklingHostMenuLabelKey> = T
export type KobatoInklingLabelKeysAreLegal = AssertInklingLabelKeys<KobatoInklingLabelKey>

export function useKobatoInklingLabels(): InklingLabelsInput | undefined {
  return useDocumentLabels()
}
