import type { ComponentType, SVGProps } from 'react'

export interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number | string
  title?: string
}

export type LucideIcon = ComponentType<IconProps>
