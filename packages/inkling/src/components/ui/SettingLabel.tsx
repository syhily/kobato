import type { ReactNode } from 'react'

export function SettingLabel({ children }: { children: ReactNode }) {
  return <div className="text-sm font-medium tracking-normal text-grey-900 dark:text-grey-300">{children}</div>
}

export function SettingDescription({ children }: { children: ReactNode }) {
  return <p className="text-xs leading-snug font-normal text-grey-700 dark:text-grey-600">{children}</p>
}
