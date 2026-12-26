'use client';

import type { FormEvent, KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import 'react-pdf/dist/Page/TextLayer.css';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import {
  buildTextItemHighlightRanges,
  extractPdfTextIndex,
  renderPdfTextWithHighlights,
  searchPdfTextIndex,
  wrapSearchHitIndex,
} from '@/lib/pdf-text-search';
import type { PdfPageTextIndex, PdfSearchHit, PdfTextIndex } from '@/lib/pdf-text-search';

// This is a browser-side deterrent, not DRM: it does not prevent screenshots or
// saving authenticated PDF bytes received by the browser.
// Keep this configuration in the same module as Document/Page. React-PDF warns
// that setting workerSrc in another module can be overwritten by module order.
pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

const PDF_OPTIONS = Object.freeze({
  cMapUrl: '/cmaps/',
  cMapPacked: true,
  standardFontDataUrl: '/standard_fonts/',
  wasmUrl: '/wasm/',
  iccUrl: '/iccs/',
});

const API = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/+$/, '');

type ViewerUser = { id: string; email: string; fullName: string; organisation: string; sessionId: string; roles?: string[] };
export type SeaspanPdfViewerProps = {
  documentUrl: string;
  title: string;
  filename: string;
  user: ViewerUser;
  initialPage?: number;
  onClose: () => void;
};
function Icon({ name }: { name: 'search' | 'previous' | 'next' | 'zoom-in' | 'zoom-out' | 'fit' | 'rotate-left' | 'rotate-right' | 'fullscreen' | 'close' | 'lock' | 'results' }) {
  const paths: Record<string, ReactNode> = {
    search: <><circle cx="10.8" cy="10.8" r="6.2"/><path d="m15.4 15.4 4.2 4.2"/></>,
    previous: <><path d="m14.5 5-7 7 7 7"/><path d="M8 12h11"/></>,
    next: <><path d="m9.5 5 7 7-7 7"/><path d="M5 12h11"/></>,
    'zoom-in': <><circle cx="10.8" cy="10.8" r="6.2"/><path d="m15.4 15.4 4.2 4.2M10.8 7.8v6M7.8 10.8h6"/></>,
    'zoom-out': <><circle cx="10.8" cy="10.8" r="6.2"/><path d="m15.4 15.4 4.2 4.2M7.8 10.8h6"/></>,
    fit: <><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><path d="M8 8 4 4m12 4 4-4m-4 12 4 4m-12-4-4 4"/></>,
    'rotate-left': <><path d="M4 9V4m0 0h5M4 4l4 4a8 8 0 1 1-1 10"/><path d="M4 12h5"/></>,
    'rotate-right': <><path d="M20 9V4m0 0h-5m5 0-4 4a8 8 0 1 0 1 10"/><path d="M20 12h-5"/></>,
    fullscreen: <><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></>,
    close: <><path d="m5 5 14 14M19 5 5 19"/></>,
    lock: <><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
    results: <><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true" className="spdf-icon" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

function WatermarkOverlay({ watermark }: { watermark: string }) {
  return (
    <div className="spdf-page-watermark" aria-hidden="true">
      {Array.from({ length: 12 }, (_, index) => <span key={index}>{watermark}</span>)}
    </div>
  );
}

function PdfPageView({
  pageInfo, scale, rotation, watermark, hits, activeHit, nearViewport, registerPage,
}: {
  pageInfo: PdfPageTextIndex;
  scale: number;
  rotation: number;
  watermark: string;
  nearViewport: boolean;
  hits: PdfSearchHit[];
  activeHit: number;
  registerPage: (page: number, element: HTMLDivElement | null) => void;
}) {
  const slotRef = useRef<HTMLDivElement>(null);
  const pageHits = useMemo(() => buildTextItemHighlightRanges(pageInfo, hits, activeHit), [pageInfo, hits, activeHit]);
  const customTextRenderer = useCallback(({ str, itemIndex }: { str: string; itemIndex: number }) => {
    return renderPdfTextWithHighlights(str, pageHits.get(itemIndex) || []);
  }, [pageHits]);

  useEffect(() => {
    registerPage(pageInfo.pageNumber, slotRef.current);
    return () => registerPage(pageInfo.pageNumber, null);
  }, [pageInfo.pageNumber, registerPage]);

  const pageWidth = (rotation % 180 === 0 ? pageInfo.width : pageInfo.height) * scale;
  const pageHeight = (rotation % 180 === 0 ? pageInfo.height : pageInfo.width) * scale;

  const handleTextLayerSuccess = () => {
    if (!hits.some((hit) => hit.matchIndex === activeHit && hit.pageNumber === pageInfo.pageNumber)) return;
    window.requestAnimationFrame(() => {
      const target = slotRef.current?.querySelector<HTMLElement>('.spdf-text-match-active');
      target?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    });
  };

  return (
    <div ref={slotRef} className="spdf-page-slot" style={{ minHeight: `${pageHeight}px` }}>
      <div className="spdf-page-paper" style={{ width: `${pageWidth}px`, minHeight: `${pageHeight}px` }}>
        {nearViewport ? (
          <Page
            pageNumber={pageInfo.pageNumber}
            scale={scale}
            rotate={rotation}
            renderTextLayer={true}
            renderAnnotationLayer={true}
            customTextRenderer={customTextRenderer}
            onRenderTextLayerSuccess={handleTextLayerSuccess}
            loading={<div className="spdf-page-placeholder">Rendering page {pageInfo.pageNumber}…</div>}
            error={<div className="spdf-page-placeholder">Unable to render page {pageInfo.pageNumber}</div>}
            className="spdf-react-page"
          />
        ) : (
          <div className="spdf-page-placeholder" style={{ width: `${pageWidth}px`, height: `${pageHeight}px` }}>Page {pageInfo.pageNumber}</div>
        )}
        <WatermarkOverlay watermark={watermark}/>
      </div>
      <div className="spdf-page-label">PAGE {pageInfo.pageNumber}</div>
    </div>
  );
}

export default function SeaspanPdfViewer({ documentUrl, title, filename, user, initialPage = 1, onClose }: SeaspanPdfViewerProps) {
  const viewerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const pageObserverRef = useRef<IntersectionObserver | null>(null);
  const [nearViewportPages, setNearViewportPages] = useState<Set<number>>(new Set());
  const searchInputRef = useRef<HTMLInputElement>(null);
  const fetchControllerRef = useRef<AbortController | null>(null);
  const indexRequestRef = useRef(0);
  const indexAbortRef = useRef<AbortController | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfDocument, setPdfDocument] = useState<PDFDocumentProxy | null>(null);
  const [textIndex, setTextIndex] = useState<PdfTextIndex | null>(null);
  const [loading, setLoading] = useState(true);
  const [indexing, setIndexing] = useState(false);
  const [error, setError] = useState('');
  const [activePage, setActivePage] = useState(Math.max(1, initialPage));
  const [pageInput, setPageInput] = useState(String(Math.max(1, initialPage)));
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [query, setQuery] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [activeHit, setActiveHit] = useState(0);
  const [showResults, setShowResults] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [issuedAt] = useState(() => new Date().toLocaleString());

  const sessionRef = user.sessionId ? user.sessionId.slice(0, 8).toUpperCase() : 'SESSION-UNAVAILABLE';
  const watermark = useMemo(() => `VIEWED BY ${user.fullName || user.email} · ${user.email} · ${user.organisation} · ${issuedAt} · SESSION ${sessionRef} · SEASPAN CONFIDENTIAL`, [user.fullName, user.email, user.organisation, user.sessionId, issuedAt]);
  const pageCount = pdfDocument?.numPages || 0;
  const pdfFile = useMemo(() => pdfBytes ? { data: pdfBytes } : null, [pdfBytes]);
  const hits = useMemo(() => searchPdfTextIndex(textIndex, searchTerm), [textIndex, searchTerm]);

  const registerPage = useCallback((page: number, element: HTMLDivElement | null) => {
    if (element) {
      element.dataset.pdfPage = String(page);
      pageRefs.current.set(page, element);
      pageObserverRef.current?.observe(element);
    } else {
      const previous = pageRefs.current.get(page);
      if (previous) pageObserverRef.current?.unobserve(previous);
      pageRefs.current.delete(page);
    }
  }, []);
  const onPageVisible = useCallback((page: number) => setActivePage(page), []);

  // One observer for the whole document keeps large PDFs from creating two
  // IntersectionObservers per page. Pages outside the viewport margin are unmounted.
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !textIndex) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNearViewportPages(new Set(textIndex.pages.map((page) => page.pageNumber)));
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      setNearViewportPages((current) => {
        const next = new Set(current);
        for (const entry of entries) {
          const pageNumber = Number((entry.target as HTMLElement).dataset.pdfPage);
          if (!pageNumber) continue;
          if (entry.isIntersecting) next.add(pageNumber);
          else next.delete(pageNumber);
        }
        return next;
      });

      const active = entries
        .filter((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.35)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (active) {
        const pageNumber = Number((active.target as HTMLElement).dataset.pdfPage);
        if (pageNumber) onPageVisible(pageNumber);
      }
    }, { root, rootMargin: '1200px 0px', threshold: [0, 0.35, 0.55, 0.75] });

    pageObserverRef.current = observer;
    for (const element of pageRefs.current.values()) observer.observe(element);
    return () => {
      observer.disconnect();
      if (pageObserverRef.current === observer) pageObserverRef.current = null;
    };
  }, [textIndex, onPageVisible]);

  const goToPage = useCallback((page: number, behavior: ScrollBehavior = 'smooth') => {
    if (!Number.isFinite(page) || page < 1 || page > pageCount) return;
    setActivePage(page);
    setPageInput(String(page));
    pageRefs.current.get(page)?.scrollIntoView({ behavior, block: 'start' });
  }, [pageCount]);

  useEffect(() => {
    const controller = new AbortController();
    const indexController = new AbortController();
    indexAbortRef.current?.abort();
    indexAbortRef.current = indexController;
    fetchControllerRef.current?.abort();
    fetchControllerRef.current = controller;
    indexRequestRef.current += 1;
    const requestId = indexRequestRef.current;

    async function loadAuthenticatedPdf() {
      setLoading(true);
      setIndexing(false);
      setError('');
      setPdfBytes(null);
      setPdfDocument(null);
      setTextIndex(null);
      setNearViewportPages(new Set());
      setActivePage(1);
      setPageInput('1');
      setQuery('');
      setSearchTerm('');
      setActiveHit(0);
      setRotation(0);
      setScale(1);

      try {
        const response = await fetch(`${API}${documentUrl}`, {
          credentials: 'include',
          cache: 'no-store',
          redirect: 'follow',
          signal: controller.signal,
        });
        if (!response.ok) {
          const contentType = response.headers.get('content-type') || '';
          let serverMessage = '';
          if (contentType.toLowerCase().includes('application/json')) {
            const payload = await response.json().catch(() => null) as { message?: string | string[] } | null;
            serverMessage = Array.isArray(payload?.message) ? payload.message.join('; ') : payload?.message || '';
          } else {
            serverMessage = (await response.text().catch(() => '')).slice(0, 500);
          }
          if (response.status === 401) throw new Error(serverMessage || 'Your session has expired. Sign in again, then reopen the document.');
          if (response.status === 403) throw new Error(serverMessage || 'Your account does not have permission to open this PDF.');
          if (response.status === 404) throw new Error(serverMessage || 'The PDF attachment or its stored file could not be found.');
          throw new Error(serverMessage || `The PDF service returned HTTP ${response.status}.`);
        }
        const contentType = response.headers.get('content-type') || '';
        if (!contentType.toLowerCase().includes('application/pdf')) {
          throw new Error(`The protected document endpoint returned '${contentType || 'an unknown content type'}' instead of application/pdf.`);
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (!bytes.length || controller.signal.aborted) return;
        setPdfBytes(bytes);
      } catch (caught) {
        if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : 'Unable to load this document.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadAuthenticatedPdf();
    return () => {
      controller.abort();
      if (fetchControllerRef.current === controller) fetchControllerRef.current = null;
      indexController.abort();
      if (indexAbortRef.current === indexController) indexAbortRef.current = null;
      if (indexRequestRef.current === requestId) indexRequestRef.current += 1;
    };
  }, [documentUrl]);

  const handleDocumentLoadSuccess = useCallback(async (loaded: PDFDocumentProxy) => {
    setPdfDocument(loaded);
    setIndexing(true);
    setError('');
    const requestId = indexRequestRef.current;
    try {
      const index = await extractPdfTextIndex(loaded, 4, indexAbortRef.current?.signal);
      if (indexRequestRef.current !== requestId) return;
      setTextIndex(index);
      const firstPageWidth = index.pages[0]?.width || 612;
      const availableWidth = scrollRef.current?.clientWidth || window.innerWidth;
      setScale(Math.min(1.12, Math.max(0.5, (availableWidth - 48) / firstPageWidth)));
    } catch (caught) {
      if (indexRequestRef.current === requestId) setError(caught instanceof Error ? caught.message : 'Text search indexing failed.');
    } finally {
      if (indexRequestRef.current === requestId) setIndexing(false);
    }
  }, []);

  const handleDocumentLoadError = useCallback((cause: Error) => {
    setLoading(false);
    setIndexing(false);
    setError(cause.message || 'The PDF could not be opened.');
  }, []);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === 'f') {
        event.preventDefault();
        event.stopPropagation();
        setShowResults(true);
        searchInputRef.current?.focus();
      }
      if ((event.ctrlKey || event.metaKey) && key === 's') {
        event.preventDefault();
        event.stopPropagation();
      }
      if (event.key === 'Escape' && !fullscreen) onClose();
    };
    const onContextMenu = (event: MouseEvent) => event.preventDefault();
    window.addEventListener('keydown', onKeyDown, true);
    viewerRef.current?.addEventListener('contextmenu', onContextMenu);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown, true);
      viewerRef.current?.removeEventListener('contextmenu', onContextMenu);
    };
  }, [onClose, fullscreen]);

  useEffect(() => { setPageInput(String(activePage)); }, [activePage]);

  useEffect(() => {
    if (!pdfDocument || !textIndex) return;
    const targetPage = Math.min(Math.max(1, initialPage), pdfDocument.numPages);
    setActivePage(targetPage);
    setPageInput(String(targetPage));
    window.requestAnimationFrame(() => pageRefs.current.get(targetPage)?.scrollIntoView({ behavior: 'auto', block: 'start' }));
  }, [pdfDocument, textIndex, initialPage]);

  useEffect(() => {
    const term = query.trim();
    if (!term) {
      setSearchTerm('');
      setActiveHit(0);
      return;
    }
    if (!textIndex) return;
    const timer = window.setTimeout(() => {
      setSearchTerm(term);
      setActiveHit(0);
      setShowResults(true);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query, textIndex]);

  useEffect(() => {
    if (!searchTerm || !hits.length) return;
    goToPage(hits[0].pageNumber);
    setActiveHit(0);
  }, [searchTerm, textIndex, hits, goToPage]);

  function moveHit(direction: -1 | 1) {
    if (!hits.length) return;
    const next = wrapSearchHitIndex(activeHit, direction, hits.length);
    setActiveHit(next);
    goToPage(hits[next].pageNumber);
  }

  function handleSearchKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      const submittedQuery = query.trim();
      if (submittedQuery !== searchTerm) {
        setSearchTerm(submittedQuery);
        setActiveHit(0);
        setShowResults(Boolean(submittedQuery));
      } else if (hits.length) {
        moveHit(event.shiftKey ? -1 : 1);
      }
    }
    if (event.key === 'Escape') {
      setQuery('');
      setSearchTerm('');
      setShowResults(false);
      searchInputRef.current?.blur();
    }
  }

  function submitPage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(pageInput);
    if (!Number.isInteger(value) || value < 1 || value > pageCount) {
      setError(`Enter a page number between 1 and ${pageCount}.`);
      return;
    }
    setError('');
    goToPage(value);
  }

  function fitWidth() {
    const page = textIndex?.pages[activePage - 1];
    if (!page || !scrollRef.current) { setScale(1); return; }
    const width = rotation % 180 === 0 ? page.width : page.height;
    setScale(Math.min(1.6, Math.max(0.5, (scrollRef.current.clientWidth - 48) / width)));
  }

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) { await viewerRef.current?.requestFullscreen?.(); setFullscreen(true); }
      else { await document.exitFullscreen(); setFullscreen(false); }
    } catch { setError('Fullscreen mode is not available in this browser.'); }
  }

  useEffect(() => {
    const update = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  const selectHit = (hit: PdfSearchHit) => {
    setActiveHit(hit.matchIndex);
    goToPage(hit.pageNumber);
  };

  const noSelectableText = Boolean(textIndex && !textIndex.hasSelectableText && textIndex.failedPages.length === 0);
  const incompleteTextIndex = Boolean(textIndex && textIndex.failedPages.length > 0);

  return (
    <div ref={viewerRef} className="spdf-viewer-overlay" role="dialog" aria-modal="true" aria-label={`PDF viewer: ${title}`}>
      <header className="spdf-toolbar">
        <div className="spdf-file-tab" title={filename}><span className="spdf-file-badge">PDF</span><span className="spdf-file-name">{filename}</span></div>
        <form className="spdf-find-form" onSubmit={(event) => { event.preventDefault(); setSearchTerm(query.trim()); setShowResults(true); }}>
          <input
            ref={searchInputRef}
            aria-label="Search document"
            aria-describedby="spdf-search-help"
            placeholder="Search document"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleSearchKeyDown}
            maxLength={120}
          />
          <button type="submit" className="spdf-tool-button spdf-search-button" title="Search document" aria-label="Search document" disabled={!textIndex || noSelectableText || !query.trim()}><Icon name="search"/></button>
          <span className="spdf-hit-count" role="status" aria-live="polite">
            {loading ? 'Loading…' : indexing ? 'Indexing…' : noSelectableText ? 'No selectable text' : hits.length ? `${activeHit + 1} of ${hits.length}` : searchTerm ? 'No matches' : ''}
          </span>
          <button type="button" className="spdf-tool-button" title="Previous match (Shift+Enter)" aria-label="Previous search result" disabled={!hits.length} onClick={() => moveHit(-1)}><Icon name="previous"/></button>
          <button type="button" className="spdf-tool-button" title="Next match (Enter)" aria-label="Next search result" disabled={!hits.length} onClick={() => moveHit(1)}><Icon name="next"/></button>
          <button type="button" className={`spdf-tool-button spdf-results-toggle${showResults ? ' active' : ''}`} title="Toggle search results" aria-label="Toggle search results" aria-expanded={showResults} onClick={() => setShowResults((value) => !value)}><Icon name="results"/></button>
        </form>
        <form className="spdf-page-control" onSubmit={submitPage}>
          <button type="button" className="spdf-tool-button" title="Previous page" aria-label="Previous page" disabled={!pageCount || activePage <= 1} onClick={() => goToPage(activePage - 1)}><Icon name="previous"/></button>
          <input aria-label="Current page number" inputMode="numeric" value={pageInput} onChange={(event) => setPageInput(event.target.value)}/>
          <span>of {pageCount || '—'}</span>
          <button type="button" className="spdf-tool-button" title="Next page" aria-label="Next page" disabled={!pageCount || activePage >= pageCount} onClick={() => goToPage(activePage + 1)}><Icon name="next"/></button>
        </form>
        <div className="spdf-tool-group">
          <span className="spdf-protected-label" title="A user-specific watermark is embedded in the PDF and overlaid on each rendered page."><Icon name="lock"/> Watermarked view</span>
          <button type="button" className="spdf-tool-button" title="Zoom out" aria-label="Zoom out" disabled={scale <= 0.5} onClick={() => setScale((value) => Math.max(0.5, Math.round((value - 0.1) * 10) / 10))}><Icon name="zoom-out"/></button>
          <button type="button" className="spdf-tool-button" title="Zoom in" aria-label="Zoom in" disabled={scale >= 2} onClick={() => setScale((value) => Math.min(2, Math.round((value + 0.1) * 10) / 10))}><Icon name="zoom-in"/></button>
          <button type="button" className="spdf-tool-button" title="Fit width" aria-label="Fit width" onClick={fitWidth}><Icon name="fit"/></button>
          <button type="button" className="spdf-tool-button" title="Rotate left" aria-label="Rotate left" onClick={() => setRotation((value) => (value + 270) % 360)}><Icon name="rotate-left"/></button>
          <button type="button" className="spdf-tool-button" title="Rotate right" aria-label="Rotate right" onClick={() => setRotation((value) => (value + 90) % 360)}><Icon name="rotate-right"/></button>
          <button type="button" className="spdf-tool-button" title="Fullscreen" aria-label="Fullscreen" onClick={toggleFullscreen}><Icon name="fullscreen"/></button>
          <button type="button" className="spdf-tool-button spdf-close-button" title="Close viewer" aria-label="Close viewer" onClick={onClose}><Icon name="close"/></button>
        </div>
      </header>
      <div id="spdf-search-help" className="spdf-visually-hidden">
        Search covers all pages. Press Enter for next match and Shift plus Enter for previous match. Press Control or Command plus F to focus search.
      </div>
      {noSelectableText && <div className="spdf-no-text-notice" role="status">This PDF contains no selectable text. It may be a scanned or image-only document; text search is unavailable.</div>}
      {incompleteTextIndex && <div className="spdf-no-text-notice" role="status">Text could not be indexed on {textIndex?.failedPages.length} page(s). Search results may be incomplete.</div>}
      {error && <div className="spdf-viewer-error" role="alert"><strong>Viewer message</strong><span>{error}</span><button type="button" onClick={() => setError('')} aria-label="Dismiss message">×</button></div>}
      <div className="spdf-viewer-body">
        {showResults && searchTerm && (
          <aside className="spdf-search-sidebar" aria-label="Search results">
            <div className="spdf-search-sidebar-head"><strong>Search results</strong><span>{hits.length}</span><button type="button" aria-label="Close search results" onClick={() => setShowResults(false)}>×</button></div>
            {hits.length ? <ol className="spdf-search-results-list">{hits.map((hit) => (
              <li key={`${hit.pageNumber}-${hit.start}`}>
                <button type="button" className={activeHit === hit.matchIndex ? 'active' : ''} aria-current={activeHit === hit.matchIndex ? 'true' : undefined} onClick={() => selectHit(hit)}>
                  <strong>Page {hit.pageNumber}</strong><span>{hit.excerpt}</span>
                </button>
              </li>
            ))}</ol> : <p className="spdf-search-empty">{indexing ? 'Preparing the document text…' : 'No matches found.'}</p>}
          </aside>
        )}
        <main ref={scrollRef} className="spdf-document-scroll" aria-label="PDF pages">
          {loading && <div className="spdf-loading-state"><span className="spdf-spinner"/>Loading secured document…</div>}
          {!loading && pdfFile && (
            <Document
              file={pdfFile}
              options={PDF_OPTIONS}
              onLoadSuccess={handleDocumentLoadSuccess}
              onLoadError={handleDocumentLoadError}
              loading={<div className="spdf-loading-state"><span className="spdf-spinner"/>Opening PDF…</div>}
              error={<div className="spdf-loading-state">Unable to open this PDF.</div>}
              noData={<div className="spdf-loading-state">No PDF data available.</div>}
              className="spdf-react-document"
              externalLinkTarget="_blank"
              externalLinkRel="noopener noreferrer nofollow"
              // Keep the pre-existing explicit loading/error behavior instead of requiring a Suspense boundary.
              suspense={false}
            >
              {textIndex?.pages.map((pageInfo) => (
                <PdfPageView
                  key={`${documentUrl}-${pageInfo.pageNumber}`}
                  pageInfo={pageInfo}
                  scale={scale}
                  rotation={rotation}
                  nearViewport={nearViewportPages.has(pageInfo.pageNumber)}
                  watermark={watermark}
                  hits={hits}
                  activeHit={activeHit}
                  registerPage={registerPage}
                />
              ))}
            </Document>
          )}
        </main>
      </div>
      <footer className="spdf-statusbar"><span><Icon name="lock"/> SEASPAN CONFIDENTIAL</span><span>VIEWED BY {user.fullName || user.email} · {user.email} · {user.organisation} · SESSION {sessionRef}</span><span>{pageCount ? `Page ${activePage} of ${pageCount}` : 'Secure document viewer'}{indexing ? ' · Indexing text' : ''}</span></footer>
    </div>
  );
}
