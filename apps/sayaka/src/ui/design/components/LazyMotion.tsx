import { MotionConfig } from 'motion/react'
import { type ComponentProps } from 'react'

export function LazyMotionConfig({ children, ...props }: ComponentProps<typeof MotionConfig>) {
  return <MotionConfig {...props}>{children}</MotionConfig>
}
