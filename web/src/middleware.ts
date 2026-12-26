import { NextRequest, NextResponse } from 'next/server';
import { buildContentSecurityPolicy } from '@/lib/content-security-policy';

function apiOrigin(isProduction: boolean): string | null {
  const configured = process.env.NEXT_PUBLIC_API_URL;

  // Relative URLs (for example Vercel's /api rewrite) are already covered by 'self'.
  if (!configured || configured.startsWith('/')) {
    return isProduction ? null : 'http://localhost:4000';
  }

  try {
    const url = new URL(configured);
    if (url.protocol === 'https:') return url.origin;
    if (!isProduction && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)) {
      return url.origin;
    }
  } catch {
    // Fail closed: do not add a fallback origin to a production allowlist.
  }

  return null;
}

export function middleware(request: NextRequest) {
  const nonceBytes = crypto.getRandomValues(new Uint8Array(16));
  const nonce = btoa(Array.from(nonceBytes, (value) => String.fromCharCode(value)).join(''));
  const isProduction = process.env.NODE_ENV === 'production';
  const contentSecurityPolicy = buildContentSecurityPolicy({
    nonce,
    apiOrigin: apiOrigin(isProduction),
    isProduction,
  });

  // Next.js reads the request CSP to extract this nonce and applies it to its
  // generated inline script elements. Forward the exact policy used on response.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', contentSecurityPolicy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', contentSecurityPolicy);

  // A document contains nonce-bearing Next.js scripts. Never reuse its HTML
  // with a CSP nonce generated for a different request. Static chunks/images
  // are excluded by the matcher and keep their normal immutable caching.
  const acceptsHtml = /\btext\/html\b/i.test(request.headers.get('accept') ?? '');
  if (acceptsHtml && (request.method === 'GET' || request.method === 'HEAD')) {
    response.headers.set('Cache-Control', 'private, no-store, max-age=0, must-revalidate');
  }

  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');

  const forwardedProtocol = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const externalProtocol = forwardedProtocol || request.nextUrl.protocol.replace(/:$/, '');
  if (isProduction && externalProtocol === 'https') {
    // One-year HSTS without includeSubDomains/preload until every subdomain is confirmed HTTPS-only.
    response.headers.set('Strict-Transport-Security', 'max-age=31536000');
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
