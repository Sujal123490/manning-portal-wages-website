'use client';

import dynamic from 'next/dynamic';
import type { SeaspanPdfViewerProps } from './SeaspanPdfViewerClient';

// PDF.js requires browser APIs. The App Router loads the implementation only
// in the browser; its worker is configured in the same module as Document/Page.
const SeaspanPdfViewerClient = dynamic<SeaspanPdfViewerProps>(
  () => import('./SeaspanPdfViewerClient'),
  {
    ssr: false,
    loading: () => (
      <div className="spdf-viewer-loading-shell" role="status" aria-live="polite">
        Opening secure PDF viewer…
      </div>
    ),
  },
);

export type { SeaspanPdfViewerProps } from './SeaspanPdfViewerClient';
export default SeaspanPdfViewerClient;
