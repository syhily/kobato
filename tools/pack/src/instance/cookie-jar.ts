function isExpiredCookie(setCookie: string): boolean {
  let maxAge: number | null = null
  let expires: number | null = null
  for (const directive of setCookie.split(';').slice(1)) {
    const eq = directive.indexOf('=')
    if (eq <= 0) {
      continue
    }
    const name = directive.slice(0, eq).trim().toLowerCase()
    const value = directive.slice(eq + 1).trim()
    if (name === 'max-age' && /^-?\d+$/.test(value)) {
      maxAge = Number(value)
    }
    if (name === 'expires' && !Number.isNaN(new Date(value).getTime())) {
      expires = new Date(value).getTime()
    }
  }
  if (maxAge !== null) {
    return maxAge <= 0
  }
  return expires !== null && expires <= Date.now()
}

export interface CookieJar {
  header(): string | undefined
  store(res: Response): void
}

export function createCookieJar(): CookieJar {
  const cookies = new Map<string, string>()
  return {
    header() {
      if (cookies.size === 0) {
        return undefined
      }
      return [...cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ')
    },
    store(res: Response) {
      for (const setCookie of res.headers.getSetCookie()) {
        const pair = setCookie.split(';')[0] ?? ''
        const eq = pair.indexOf('=')
        if (eq <= 0) {
          continue
        }
        const name = pair.slice(0, eq).trim()
        if (isExpiredCookie(setCookie)) {
          cookies.delete(name)
          continue
        }
        cookies.set(name, pair.slice(eq + 1).trim())
      }
    },
  }
}
