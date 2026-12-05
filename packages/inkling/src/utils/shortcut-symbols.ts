import { UI_SYMBOLS } from '@kobato/sdk/ui-symbols'

function isMac() {
  return navigator.userAgent.includes('Mac')
}

export function ctrlOrCmdSymbol() {
  return isMac() ? UI_SYMBOLS.keyCmd : UI_SYMBOLS.keyCtrl
}

export function ctrlOrSymbol() {
  return isMac() ? UI_SYMBOLS.keyControl : UI_SYMBOLS.keyCtrl
}

export function altOrOption() {
  return isMac() ? UI_SYMBOLS.keyOption : UI_SYMBOLS.keyAlt
}
