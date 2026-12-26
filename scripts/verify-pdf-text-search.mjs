import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildTextItemHighlightRanges,
  extractPdfTextIndex,
  normalizePdfText,
  renderPdfTextWithHighlights,
  searchPdfTextIndex,
  wrapSearchHitIndex,
} from '../apps/web/src/lib/pdf-text-search.ts';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

function mockPdf(pages) {
  return {
    numPages: pages.length,
    async getPage(pageNumber) {
      const page = pages[pageNumber - 1];
      if (page?.fail) throw new Error('page extraction failed');
      return {
        async getTextContent() { return { items: page?.items ?? [] }; },
        getViewport() { return { width: page?.width ?? 612, height: page?.height ?? 792 }; },
      };
    },
  };
}

test('normalizes whitespace without losing searchable word boundaries', () => {
  assert.equal(normalizePdfText('  Chief\n\tEngineer   Rank  '), 'Chief Engineer Rank');
});

test('extracts text from every page with the document page numbers and dimensions', async () => {
  const index = await extractPdfTextIndex(mockPdf([
    { width: 600, height: 800, items: [{ str: 'Chief' }, { str: 'Engineer' }] },
    { width: 612, height: 792, items: [{ str: 'Second page content' }] },
  ]), 2);
  assert.equal(index.pages.length, 2);
  assert.equal(index.pages[0].text, 'Chief Engineer');
  assert.equal(index.pages[1].text, 'Second page content');
  assert.equal(index.pages[0].width, 600);
  assert.equal(index.hasSelectableText, true);
});

test('case-insensitive search finds all occurrences, including across text items', async () => {
  const index = await extractPdfTextIndex(mockPdf([
    { items: [{ str: 'Chief ' }, { str: 'Engineer and chief engineer' }] },
    { items: [{ str: 'ELECTRO TECHNICAL OFFICER' }] },
  ]));
  const hits = searchPdfTextIndex(index, 'CHIEF ENGINEER');
  assert.equal(hits.length, 2);
  assert.deepEqual(hits.map((hit) => hit.pageNumber), [1, 1]);
  assert.equal(hits[0].excerpt.toLowerCase().includes('chief engineer'), true);
});

test('counts matches across pages and provides surrounding snippets', async () => {
  const index = await extractPdfTextIndex(mockPdf([
    { items: [{ str: 'Rank: Chief Engineer; Rank: Chief Engineer' }] },
    { items: [{ str: 'Chief Engineer — second page' }] },
  ]));
  const hits = searchPdfTextIndex(index, 'chief engineer');
  assert.equal(hits.length, 3);
  assert.deepEqual(hits.map((hit) => hit.pageNumber), [1, 1, 2]);
  assert.ok(hits.every((hit) => hit.excerpt.length > 0));
});

test('returns no matches for an empty query or missing index', () => {
  assert.deepEqual(searchPdfTextIndex(null, 'chief'), []);
  assert.deepEqual(searchPdfTextIndex({ pages: [], hasSelectableText: false, totalCharacters: 0, failedPages: [] }, '   '), []);
});

test('Next and Previous navigation wraps at both ends', () => {
  assert.equal(wrapSearchHitIndex(0, -1, 4), 3);
  assert.equal(wrapSearchHitIndex(3, 1, 4), 0);
  assert.equal(wrapSearchHitIndex(0, 1, 4), 1);
  assert.equal(wrapSearchHitIndex(2, -1, 4), 1);
  assert.equal(wrapSearchHitIndex(0, 1, 0), 0);
});

test('maps search matches back to the original text spans for React-PDF highlighting', async () => {
  const index = await extractPdfTextIndex(mockPdf([
    { items: [{ str: 'Chief ' }, { str: 'Engineer is on watch' }] },
  ]));
  const hits = searchPdfTextIndex(index, 'chief engineer');
  const ranges = buildTextItemHighlightRanges(index.pages[0], hits, 0);
  assert.deepEqual(ranges.get(0)?.map(({ start, end, active }) => ({ start, end, active })), [
    { start: 0, end: 5, active: true },
  ]);
  assert.deepEqual(ranges.get(1)?.map(({ start, end, active }) => ({ start, end, active })), [
    { start: 0, end: 8, active: true },
  ]);
});

test('highlights every match in yellow and the active match distinctly', () => {
  const html = renderPdfTextWithHighlights('Chief Engineer · Chief Engineer', [
    { start: 0, end: 14, matchIndex: 0, active: false },
    { start: 17, end: 31, matchIndex: 1, active: true },
  ]);
  assert.equal((html.match(/<mark /g) || []).length, 2);
  assert.match(html, /spdf-text-match-active/);
  assert.match(html, /Chief Engineer/);
});

test('escapes untrusted PDF text before returning custom text-layer markup', () => {
  assert.equal(renderPdfTextWithHighlights('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
});

test('reports a genuinely textless scanned PDF without invoking OCR', async () => {
  const index = await extractPdfTextIndex(mockPdf([
    { items: [] },
    { items: [{ type: 'image', width: 100, height: 100 }] },
  ]));
  assert.equal(index.hasSelectableText, false);
  assert.equal(index.failedPages.length, 0);
});

test('isolates a page text extraction failure and identifies incomplete indexing', async () => {
  const index = await extractPdfTextIndex(mockPdf([
    { items: [{ str: 'text page' }] },
    { fail: true },
  ]));
  assert.equal(index.hasSelectableText, true);
  assert.deepEqual(index.failedPages, [2]);
  assert.equal(index.pages[1].text, '');
});

test('stops scheduling further page reads when indexing is aborted', async () => {
  const controller = new AbortController();
  let requested = 0;
  const pdf = {
    numPages: 100,
    async getPage(pageNumber) {
      requested += 1;
      if (pageNumber === 1) controller.abort();
      return {
        async getTextContent() { return { items: [{ str: `page ${pageNumber}` }] }; },
        getViewport() { return { width: 612, height: 792 }; },
      };
    },
  };
  await assert.rejects(extractPdfTextIndex(pdf, 1, controller.signal), /cancelled/i);
  assert.equal(requested, 1);
});

test('React-PDF viewer stays authenticated, self-hosted, searchable and watermarked', () => {
  const viewer = read('apps/web/src/components/SeaspanPdfViewerClient.tsx');
  const wrapper = read('apps/web/src/components/SeaspanPdfViewer.tsx');
  const css = read('apps/web/src/app/globals.css');
  const copyWorker = read('scripts/copy-pdf-worker.cjs');
  const publicWorker = read('apps/web/public/pdf.worker.min.mjs');
  const csp = read('apps/web/src/lib/content-security-policy.ts');
  const webPackage = JSON.parse(read('apps/web/package.json'));
  const lock = JSON.parse(read('package-lock.json'));

  assert.match(viewer, /from 'react-pdf'/);
  assert.match(viewer, /react-pdf\/dist\/Page\/TextLayer\.css/);
  assert.match(viewer, /react-pdf\/dist\/Page\/AnnotationLayer\.css/);
  assert.match(viewer, /GlobalWorkerOptions\.workerSrc = '\/pdf\.worker\.min\.mjs'/);
  assert.match(viewer, /cMapUrl:\s*'\/cmaps\//);
  assert.match(viewer, /standardFontDataUrl:\s*'\/standard_fonts\//);
  assert.match(viewer, /wasmUrl:\s*'\/wasm\//);
  assert.match(viewer, /iccUrl:\s*'\/iccs\//);
  assert.match(csp, /wasm-unsafe-eval/);
  assert.doesNotMatch(csp, /https?:\/\/[^'\s]+pdfjs|unpkg\.com|jsdelivr\.net/);
  assert.match(viewer, /credentials:\s*'include'/);
  assert.match(viewer, /cache:\s*'no-store'/);
  assert.match(viewer, /renderTextLayer=\{true\}/);
  assert.match(viewer, /<WatermarkOverlay watermark=\{watermark\}\s*\/>/);
  assert.match(viewer, /textIndex\?\.pages\.map\([\s\S]*watermark=\{watermark\}/, 'every indexed page must receive the identity watermark');
  assert.match(viewer, /Array\.from\(\{ length: 12 \}/, 'watermark must repeat across each rendered page');
  assert.match(css, /\.spdf-page-watermark[^}]*pointer-events:\s*none/);
  assert.match(css, /\.spdf-page-paper\s*\{[^}]*container-type:\s*inline-size/);
  assert.match(css, /font-size:\s*clamp\(6px,\s*1\.15cqw,\s*11px\)/);
  assert.match(css, /\.spdf-react-document\s*\{[^}]*width:\s*max-content;\s*min-width:\s*100%/);
  assert.match(css, /\.spdf-page-paper \.react-pdf__Page__canvas\s*\{[^}]*max-width:\s*none/);
  assert.match(wrapper, /ssr:\s*false/);
  assert.match(copyWorker, /pdf\.worker\.min\.mjs/);
  assert.match(publicWorker, /6\.5\.438/, 'checked-in worker must match the locked PDF.js runtime version');
  assert.match(copyWorker, /'cmaps', 'standard_fonts', 'wasm', 'iccs'/);
  assert.equal(webPackage.dependencies['react-pdf'], '11.1.0');
  assert.equal(webPackage.dependencies['pdfjs-dist'], '6.5.438');
  assert.equal(lock.packages['node_modules/react-pdf'].version, '11.1.0');
  assert.equal(lock.packages['node_modules/react-pdf'].dependencies['pdfjs-dist'], '6.5.438');
  assert.equal(lock.packages['node_modules/pdfjs-dist'].version, '6.5.438');
  assert.equal(Object.keys(lock.packages).filter((name) => name.endsWith('/pdfjs-dist') || name === 'node_modules/pdfjs-dist').length, 1);
  assert.doesNotMatch(viewer, /tesseract|iframe|window\.print/);
});
