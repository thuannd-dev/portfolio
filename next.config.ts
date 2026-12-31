import type { NextConfig } from 'next';
import { reportingOrigin, reportOnlyHeaders } from './src/lib/csp-config';
import { parseBuildPreviewMode } from './src/components/three/devices/preview-policy';

const origin = reportingOrigin(process.env);
const previewModeConfig = parseBuildPreviewMode(process.env.NEXT_PUBLIC_PROJECT_PREVIEW_MODE);
if (!previewModeConfig.valid) {
  console.warn(
    `[Portfolio Preview] Unknown NEXT_PUBLIC_PROJECT_PREVIEW_MODE="${previewModeConfig.raw}"; falling back to "economy".`
  );
}

const nextConfig: NextConfig = {
  // Embed the same validated build-time values in routes, headers, and build verification.
  env: {
    CSP_COLLECTOR_ORIGIN: origin,
    PROJECT_PREVIEW_MODE_RAW: process.env.NEXT_PUBLIC_PROJECT_PREVIEW_MODE ?? '',
  },
  images: {
    formats: ['image/avif', 'image/webp'],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          ...reportOnlyHeaders(origin),
        ],
      },
      {
        source: '/images/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, stale-while-revalidate=86400',
          },
        ],
      },
      {
        source: '/models/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, stale-while-revalidate=86400',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
