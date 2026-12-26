import type { NextConfig } from 'next';

const DEFAULT_API = 'https://seaspanportalv07979-api.vercel.app';

// On Vercel the browser calls /api on the website itself, and Next forwards it to
// the API. This keeps the session cookie first-party.
if (process.env.VERCEL) process.env.NEXT_PUBLIC_API_URL = '/api';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
  async rewrites() {
    const configured = process.env.API_PROXY_TARGET || (process.env.VERCEL ? DEFAULT_API : '');
    const target = configured.replace(/\/+$/, '').replace(/\/api$/, '');
    return target ? [{ source: '/api/:path*', destination: `${target}/api/:path*` }] : [];
  },
};

export default nextConfig;
