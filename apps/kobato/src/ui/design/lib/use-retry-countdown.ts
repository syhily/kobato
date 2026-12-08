import { useEffect, useState } from 'react'

export function useRetryCountdown(retryAt: number | null): number | null {
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    if (retryAt === null) {
      return
    }
    let timer: ReturnType<typeof setInterval> | null = null
    const refresh = () => {
      const current = Date.now()
      setNow(current)
      if (current >= retryAt && timer !== null) {
        clearInterval(timer)
        timer = null
      }
    }
    const kickoff = setTimeout(refresh, 0)
    timer = setInterval(refresh, 1000)
    return () => {
      clearTimeout(kickoff)
      if (timer !== null) {
        clearInterval(timer)
      }
    }
  }, [retryAt])

  if (retryAt === null) {
    return null
  }
  return Math.max(0, Math.ceil((retryAt - now) / 1000))
}
