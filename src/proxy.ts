import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { isAppOutdated } from '@/lib/app-version'

/** App screens that must be blocked for outdated Android builds. */
const GATED_PREFIXES = ['/dashboard', '/admin']

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Skip middleware for API routes, static files, and Next.js internals
  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/_next/') ||
    pathname.includes('.')
  ) {
    return NextResponse.next()
  }

  // Older Tabled Android builds get a blocking "Update required" screen before
  // the dashboard renders. Browsers (no TabledApp User-Agent) are unaffected.
  if (
    pathname !== '/app-update' &&
    GATED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)) &&
    isAppOutdated(request.headers.get('user-agent'))
  ) {
    const url = request.nextUrl.clone()
    url.pathname = '/app-update'
    url.search = ''
    return NextResponse.rewrite(url)
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!api|_next/static|_next/image|favicon.ico).*)',
  ],
}
