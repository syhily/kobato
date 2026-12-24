type CubicBezier = [number, number, number, number]

const geistEasing: CubicBezier = [0.175, 0.885, 0.32, 1.1]
export const geistEase: CubicBezier = geistEasing

export const defaultTransition = { duration: 0.15, ease: geistEase }

export const transitions = {
  spring: { type: 'spring' as const, stiffness: 300, damping: 30 },
  gentle: { type: 'spring' as const, stiffness: 200, damping: 25 },
  drawer: { type: 'spring' as const, stiffness: 400, damping: 35 },
  fade: { duration: 0.3, ease: 'easeOut' as const },
  trackSwap: { duration: 0.2, ease: 'easeOut' as const },
  detailFade: { duration: 0.4, ease: [0.16, 1, 0.3, 1] satisfies CubicBezier },
  stagger: { staggerChildren: 0.05 },
  slowLoop: { repeat: Infinity, duration: 20, ease: 'easeInOut' as const },
  pulseLoop: { repeat: Infinity, duration: 6, ease: 'easeInOut' as const, repeatType: 'reverse' as const },
  popup: { type: 'spring' as const, duration: 0.35, bounce: 0.15 },
  popupFade: { duration: 0.2, ease: [0.16, 1, 0.3, 1] satisfies CubicBezier },
  dialog: { type: 'spring' as const, duration: 0.3, bounce: 0.15 },
  menu: { type: 'spring' as const, duration: 0.25, bounce: 0.15 },
}
