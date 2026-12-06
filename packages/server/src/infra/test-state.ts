const resets: Array<() => void> = []

export function registerProductStateReset(reset: () => void): void {
  if (resets.includes(reset)) {
    return
  }
  resets.push(reset)
}

export function resetProductStateForTests(): void {
  for (const reset of resets) {
    try {
      reset()
    } catch {}
  }
}
