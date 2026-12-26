import React from 'react';

type ClientPaginationProps = {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  pageSizeOptions?: number[];
  label?: string;
  className?: string;
};

export default function ClientPagination({
  page, pageSize, total, onPageChange, onPageSizeChange,
  pageSizeOptions = [10, 25, 50], label = 'Table pagination', className = '',
}: ClientPaginationProps) {
  if (total <= 0) return null;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(Math.max(1, page), pageCount);
  const startPage = Math.max(1, Math.min(currentPage - 2, pageCount - 4));
  const pages = Array.from({ length: Math.min(5, pageCount) }, (_, index) => startPage + index);
  const start = (currentPage - 1) * pageSize + 1;
  const end = Math.min(currentPage * pageSize, total);

  return (
    <div className={`pager ${className}`.trim()}>
      <div className="pager-info" aria-live="polite">
        Showing <strong>{start.toLocaleString()}–{end.toLocaleString()}</strong> of <strong>{total.toLocaleString()}</strong>
      </div>
      <div className="pager-controls">
        <label className="pager-size">
          <span>Rows per page</span>
          <select aria-label="Rows per page" value={pageSize} onChange={(event) => { onPageSizeChange(Number(event.target.value)); onPageChange(1); }}>
            {pageSizeOptions.map((size) => <option value={size} key={size}>{size}</option>)}
          </select>
        </label>
        <nav className="pager-pages" aria-label={label}>
          <button type="button" className="pager-button" disabled={currentPage <= 1} onClick={() => onPageChange(currentPage - 1)}>Previous</button>
          {startPage > 1 && <><button type="button" className="pager-button" onClick={() => onPageChange(1)}>1</button>{startPage > 2 && <span className="pager-ellipsis">…</span>}</>}
          {pages.map((pageNumber) => (
            <button type="button" className="pager-button" key={pageNumber} aria-current={pageNumber === currentPage ? 'page' : undefined} onClick={() => onPageChange(pageNumber)}>{pageNumber}</button>
          ))}
          {startPage + pages.length - 1 < pageCount && <>{startPage + pages.length < pageCount && <span className="pager-ellipsis">…</span>}<button type="button" className="pager-button" onClick={() => onPageChange(pageCount)}>{pageCount}</button></>}
          <button type="button" className="pager-button" disabled={currentPage >= pageCount} onClick={() => onPageChange(currentPage + 1)}>Next</button>
        </nav>
      </div>
    </div>
  );
}
