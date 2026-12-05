export type ActionBannerKind = 'draft' | 'published'

export interface ActionBannerState {
  kind: ActionBannerKind
  slug: string
}

export interface PendingBannerLegs {
  kind: ActionBannerKind
  remaining: number
}

export function armBannerLegs(kind: ActionBannerKind, legs: number): PendingBannerLegs {
  return { kind, remaining: legs }
}

export function settleBannerLeg(
  pending: PendingBannerLegs | null,
  slug: string,
): { pending: PendingBannerLegs | null; banner: ActionBannerState | null } {
  if (pending === null) {
    return { pending: null, banner: null }
  }
  if (pending.remaining > 1) {
    return { pending: { kind: pending.kind, remaining: pending.remaining - 1 }, banner: null }
  }
  return { pending: null, banner: { kind: pending.kind, slug } }
}
