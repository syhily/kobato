import type { ComponentType, SVGProps } from 'react'

interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number | string
  title?: string
}

export type LucideIcon = ComponentType<IconProps>
