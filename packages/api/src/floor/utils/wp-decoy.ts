const LEGIT_WP_PATHS = new Set(['/admin/signin', '/admin', '/admin/', '/admin/setup'])

export function isWordPressDecoyPath(pathname: string): boolean {
  if (LEGIT_WP_PATHS.has(pathname)) {
    return false
  }
  return (
    pathname.startsWith('/wp-content/') ||
    pathname.startsWith('/wp-includes/') ||
    pathname === '/cgi-bin' ||
    pathname.startsWith('/cgi-bin/') ||
    pathname.endsWith('.php')
  )
}

export const NOT_WORDPRESS_STATUS_TEXT = 'Not WordPress'
