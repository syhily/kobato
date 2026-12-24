export interface TrailingSlashPolicy {
  readonly skipPrefixes?: readonly string[]
  readonly skipExact?: readonly string[]
}

const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD'])

export function trailingSlashRedirectTarget(
  pathname: string,
  search: string,
  method: string,
  policy: TrailingSlashPolicy = {},
): string | null {
  if (!SAFE_METHODS.has(method)) {
    return null
  }
  if (pathname === '/') {
    return null
  }
  if ((policy.skipPrefixes ?? []).some((prefix) => pathname.startsWith(prefix))) {
    return null
  }
  if ((policy.skipExact ?? []).includes(pathname)) {
    return null
  }
  const normalised = pathname.replace(/\/+$/, '')
  if (normalised === '' || normalised === pathname) {
    return null
  }
  return normalised + search
}
