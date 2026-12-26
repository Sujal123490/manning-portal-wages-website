export interface ContentSecurityPolicyOptions {
  nonce: string;
  apiOrigin?: string | null;
  isProduction: boolean;
}

/**
 * Build the web application's single CSP policy.
 *
 * Same-origin script sources are intentionally retained alongside the nonce:
 * Next.js emits parser-loaded chunks from /_next/static as well as nonce-bearing
 * inline bootstrap/hydration scripts. Do not add strict-dynamic here: it causes
 * modern browsers to ignore 'self' for script loading.
 */
export function buildContentSecurityPolicy({
  nonce,
  apiOrigin,
  isProduction,
}: ContentSecurityPolicyOptions): string {
  if (!nonce || /[;\s']/u.test(nonce)) {
    throw new Error('A valid CSP nonce is required.');
  }

  const scriptSources = ["'self'", `'nonce-${nonce}'`];
  // PDF.js uses self-hosted WebAssembly decoders for JPEG 2000/JBIG2 PDFs.
  // This keyword permits WebAssembly compilation only; it does not enable JS eval.
  scriptSources.push("'wasm-unsafe-eval'");
  if (!isProduction) scriptSources.push("'unsafe-eval'");

  const connectionSources = ["'self'"];
  if (apiOrigin) connectionSources.push(apiOrigin);
  if (!isProduction) connectionSources.push('ws:', 'wss:');

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSources.join(' ')}`,
    // Keep inline styles for existing React style props; no remote stylesheet is needed.
    "style-src 'self' 'unsafe-inline'",
    // The application uses local assets, inline SVG data URIs and blob-backed previews.
    "img-src 'self' data: blob: https:",
    // Inter is bundled by next/font; only same-origin and data-backed fonts are required.
    "font-src 'self' data:",
    `connect-src ${connectionSources.join(' ')}`,
    "worker-src 'self' blob:",
    "frame-src 'self' blob:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isProduction ? ['upgrade-insecure-requests'] : []),
  ];

  return directives.join('; ');
}
