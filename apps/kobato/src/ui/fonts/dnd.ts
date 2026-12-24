import type { FontSlot } from '@kobato/api/contracts/admin/fonts'

import { isMemberOf, isRecord } from '@kobato/api/floor/utils/type-guards'

export type LibraryDragData = { type: 'library'; fontId: string }
export type SlotItemDragData = { type: 'slotItem'; slot: FontSlot; fontId: string }
export type SlotDropData = { type: 'slot'; slot: FontSlot }
export type DragData = LibraryDragData | SlotItemDragData

const FONT_SLOTS = ['global', 'post', 'code'] as const

function isFontSlot(value: unknown): value is FontSlot {
  return isMemberOf(FONT_SLOTS, value)
}

export function isDragData(value: unknown): value is DragData {
  if (!isRecord(value)) {
    return false
  }
  if (value.type === 'library') {
    return typeof value.fontId === 'string'
  }
  if (value.type === 'slotItem') {
    return typeof value.fontId === 'string' && isFontSlot(value.slot)
  }
  return false
}

export function isSlotItemData(value: unknown): value is SlotItemDragData {
  return isDragData(value) && value.type === 'slotItem'
}

export function isSlotDropData(value: unknown): value is SlotDropData {
  return isRecord(value) && value.type === 'slot' && isFontSlot(value.slot)
}

export const libDragId = (fontId: string) => `lib:${fontId}` as const
export const slotItemId = (slot: FontSlot, fontId: string) => `slot:${slot}:${fontId}` as const
export const slotDropId = (slot: FontSlot) => `dropzone:${slot}` as const
