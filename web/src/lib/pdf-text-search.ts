export interface PdfTextItemLike {
  str: string;
  hasEOL?: boolean;
}

export interface PdfTextPageLike {
  getTextContent(): Promise<{ items: Array<unknown> }>;
  getViewport(options: { scale: number; rotation?: number }): { width: number; height: number };
}

export interface PdfDocumentLike {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfTextPageLike>;
}

export interface PdfTextRun {
  itemIndex: number;
  text: string;
  start: number;
  end: number;
  sourceOffsets: number[];
  sourceLength: number;
}

export interface PdfPageTextIndex {
  pageNumber: number;
  width: number;
  height: number;
  text: string;
  items: PdfTextRun[];
}

export interface PdfTextIndex {
  pages: PdfPageTextIndex[];
  hasSelectableText: boolean;
  totalCharacters: number;
  failedPages: number[];
}

export interface PdfSearchHit {
  matchIndex: number;
  pageNumber: number;
  start: number;
  end: number;
  excerpt: string;
}

export interface TextHighlightRange {
  start: number;
  end: number;
  matchIndex: number;
  active: boolean;
}

function normalizeWithOffsets(value: string): { text: string; offsets: number[] } {
  const text: string[] = [];
  const offsets: number[] = [];
  let pendingWhitespace: number | null = null;

  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (/\s/u.test(character)) {
      if (text.length && pendingWhitespace === null) pendingWhitespace = index;
      continue;
    }

    if (pendingWhitespace !== null) {
      text.push(' ');
      offsets.push(pendingWhitespace);
      pendingWhitespace = null;
    }
    text.push(character);
    offsets.push(index);
  }

  return { text: text.join(''), offsets };
}

export function normalizePdfText(value: string): string {
  return normalizeWithOffsets(String(value ?? '')).text;
}

function isTextItem(value: unknown): value is PdfTextItemLike {
  return Boolean(value && typeof value === 'object' && 'str' in value && typeof (value as { str?: unknown }).str === 'string');
}

function buildPageIndex(pageNumber: number, width: number, height: number, rawItems: unknown[]): PdfPageTextIndex {
  const pageText: string[] = [];
  const items: PdfTextRun[] = [];
  let length = 0;

  rawItems.forEach((rawItem, itemIndex) => {
    if (!isTextItem(rawItem)) return;
    const rawText = rawItem.str;
    const normalized = normalizeWithOffsets(rawText);
    if (!normalized.text) return;

    if (length > 0) {
      pageText.push(' ');
      length += 1;
    }

    const start = length;
    pageText.push(normalized.text);
    length += normalized.text.length;
    items.push({
      itemIndex,
      text: normalized.text,
      start,
      end: length,
      sourceOffsets: normalized.offsets,
      sourceLength: rawText.length,
    });
  });

  return { pageNumber, width, height, text: pageText.join(''), items };
}

/** Extracts every page's text with bounded parallelism to avoid loading large PDFs all at once. */
export async function extractPdfTextIndex(
  pdf: PdfDocumentLike,
  concurrency = 4,
  signal?: AbortSignal,
): Promise<PdfTextIndex> {
  const pages = new Array<PdfPageTextIndex>(pdf.numPages);
  const failedPages: number[] = [];
  let nextPage = 1;
  const workerCount = Math.max(1, Math.min(Math.floor(concurrency) || 1, pdf.numPages || 1));

  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (!signal?.aborted) {
      const pageNumber = nextPage;
      nextPage += 1;
      if (pageNumber > pdf.numPages) return;

      try {
        const page = await pdf.getPage(pageNumber);
        const [content, viewport] = await Promise.all([
          page.getTextContent(),
          Promise.resolve(page.getViewport({ scale: 1 })),
        ]);
        pages[pageNumber - 1] = buildPageIndex(pageNumber, viewport.width, viewport.height, content.items);
      } catch {
        if (signal?.aborted) return;
        failedPages.push(pageNumber);
        pages[pageNumber - 1] = { pageNumber, width: 612, height: 792, text: '', items: [] };
      }
    }
  }));

  if (signal?.aborted) throw new Error('PDF text indexing was cancelled.');

  const safePages = pages.map((page, index) => page || {
    pageNumber: index + 1, width: 612, height: 792, text: '', items: [],
  });
  const totalCharacters = safePages.reduce((total, page) => total + page.text.length, 0);

  return {
    pages: safePages,
    hasSelectableText: totalCharacters > 0,
    totalCharacters,
    failedPages: failedPages.sort((a, b) => a - b),
  };
}

export function searchPdfTextIndex(index: PdfTextIndex | null, query: string): PdfSearchHit[] {
  const needle = normalizePdfText(query).toLowerCase();
  if (!index || !needle) return [];

  const hits: PdfSearchHit[] = [];
  for (const page of index.pages) {
    const haystack = page.text.toLowerCase();
    let cursor = 0;
    while (cursor <= haystack.length - needle.length) {
      const start = haystack.indexOf(needle, cursor);
      if (start < 0) break;
      const end = start + needle.length;
      const excerptStart = Math.max(0, start - 58);
      const excerptEnd = Math.min(page.text.length, end + 72);
      const prefix = excerptStart > 0 ? '…' : '';
      const suffix = excerptEnd < page.text.length ? '…' : '';
      hits.push({
        matchIndex: hits.length,
        pageNumber: page.pageNumber,
        start,
        end,
        excerpt: `${prefix}${page.text.slice(excerptStart, excerptEnd).trim()}${suffix}`,
      });
      cursor = end;
    }
  }
  return hits;
}

export function wrapSearchHitIndex(current: number, direction: -1 | 1, total: number): number {
  if (total <= 0) return 0;
  return (current + direction + total) % total;
}

/** Maps normalized full-page matches back to the original text item offsets used by React-PDF. */
export function buildTextItemHighlightRanges(
  page: PdfPageTextIndex,
  hits: PdfSearchHit[],
  activeMatchIndex: number,
): Map<number, TextHighlightRange[]> {
  const result = new Map<number, TextHighlightRange[]>();
  const pageHits = hits.filter((hit) => hit.pageNumber === page.pageNumber);

  for (const hit of pageHits) {
    for (const item of page.items) {
      const overlapStart = Math.max(hit.start, item.start);
      const overlapEnd = Math.min(hit.end, item.end);
      if (overlapStart >= overlapEnd) continue;

      const localStart = overlapStart - item.start;
      const localEnd = overlapEnd - item.start;
      const sourceStart = item.sourceOffsets[localStart];
      const sourceEnd = localEnd < item.sourceOffsets.length
        ? item.sourceOffsets[localEnd]
        : (item.sourceOffsets[localEnd - 1] ?? -1) + 1;
      if (sourceStart === undefined || sourceEnd <= sourceStart) continue;

      const ranges = result.get(item.itemIndex) || [];
      ranges.push({
        start: sourceStart,
        end: sourceEnd,
        matchIndex: hit.matchIndex,
        active: hit.matchIndex === activeMatchIndex,
      });
      result.set(item.itemIndex, ranges);
    }
  }

  for (const [itemIndex, ranges] of result) {
    result.set(itemIndex, ranges.sort((a, b) => a.start - b.start));
  }
  return result;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character] || character);
}

export function renderPdfTextWithHighlights(
  source: string,
  ranges: TextHighlightRange[] = [],
): string {
  if (!ranges.length) return escapeHtml(source);

  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  const output: string[] = [];
  let cursor = 0;

  for (const range of sorted) {
    const start = Math.max(cursor, Math.min(source.length, range.start));
    const end = Math.max(start, Math.min(source.length, range.end));
    if (end <= start) continue;
    output.push(escapeHtml(source.slice(cursor, start)));
    output.push(`<mark class="spdf-text-match${range.active ? ' spdf-text-match-active' : ''}" data-spdf-match-index="${range.matchIndex}">${escapeHtml(source.slice(start, end))}</mark>`);
    cursor = end;
  }
  output.push(escapeHtml(source.slice(cursor)));
  return output.join('');
}
