import { BRANDING_SLOTS, type BrandingSlot } from '@kobato/api/floor/settings/sections/assets'
import { describe, expect, it } from 'vitest'

import { SLOT_GROUPS } from '@/ui/branding/branding-slot-groups'

const UNMANAGED_SLOTS: readonly BrandingSlot[] = ['defaultMusicCover']

describe('SLOT_GROUPS floor coverage', () => {
  it('gives every managed floor slot exactly one row and never a hidden row to an unmanaged slot', () => {
    const listed = SLOT_GROUPS.flatMap((group) => group.slots.map((meta) => meta.slot))
    const managed = BRANDING_SLOTS.filter((slot) => !UNMANAGED_SLOTS.includes(slot))

    expect(new Set(listed).size, 'a floor slot must not appear in two rows').toBe(listed.length)
    expect(
      [...listed].sort(),
      'SLOT_GROUPS must cover the floor slots exactly: add a SLOT_GROUPS row for the missing slot, or — when a slot is served without an admin control on purpose — list it in UNMANAGED_SLOTS',
    ).toEqual([...managed].sort())
    expect(
      UNMANAGED_SLOTS.filter((slot) => listed.includes(slot)),
      'an unmanaged slot gained a row — give it its admin control and remove it from UNMANAGED_SLOTS',
    ).toEqual([])
    expect(
      UNMANAGED_SLOTS.filter((slot) => !BRANDING_SLOTS.includes(slot)),
      'UNMANAGED_SLOTS must only name real floor branding slots',
    ).toEqual([])
  })
})
