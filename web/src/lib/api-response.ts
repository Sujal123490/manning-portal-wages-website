export type ApiErrorResponse = {
  message?: string | string[];
  error?: string;
};

function safeEndpoint(value: string) {
  if (!value) return 'unknown endpoint';
  try {
    const url = new URL(value);
    // Do not surface query strings or fragments in UI diagnostics.
    return `${url.origin}${url.pathname}`;
  } catch {
    return value.split(/[?#]/, 1)[0] || 'unknown endpoint';
  }
}

function apiErrorMessage(payload: unknown, fallback: string) {
  if (!payload || typeof payload !== 'object') return fallback;
  const body = payload as ApiErrorResponse;
  if (Array.isArray(body.message)) return body.message.join(', ');
  if (typeof body.message === 'string' && body.message.trim()) return body.message;
  if (typeof body.error === 'string' && body.error.trim()) return body.error;
  return fallback;
}

/**
 * Parse a NestJS JSON response without leaking the browser's raw JSON.parse error.
 * A Vercel/Next.js HTML 404 page is not an authentication failure; it means the
 * browser reached a web route instead of the configured JSON API endpoint.
 */
export async function readApiJsonResponse<T extends ApiErrorResponse>(
  response: Response,
  operation: string,
): Promise<T> {
  const rawBody = await response.text();
  const contentType = response.headers.get('content-type') || 'unknown content type';
  let payload: unknown;

  try {
    payload = rawBody.trim() ? JSON.parse(rawBody) : {};
  } catch {
    const looksLikeHtml = /text\/html/i.test(contentType)
      || /^\s*(?:<!doctype\s+html|<html\b|<head\b|<body\b)/i.test(rawBody);

    if (looksLikeHtml) {
      const redirectNote = response.redirected
        ? ' The request was redirected before the API response was returned.'
        : '';
      throw new Error(
        `${operation} received an HTML page instead of a JSON API response `
        + `(HTTP ${response.status}; ${contentType}). Request: ${safeEndpoint(response.url)}.`
        + `${redirectNote} The deployed frontend is likely pointing to a web page instead of the NestJS API. `
        + 'In Vercel, set NEXT_PUBLIC_API_URL to the public NestJS API base URL ending in /api '
        + '(not the frontend Vercel URL or localhost), then redeploy. '
        + 'Verify that GET <API URL>/health returns JSON containing status: "ok".',
      );
    }

    throw new Error(
      `${operation} returned an unreadable response (HTTP ${response.status}; ${contentType}) `
      + `from ${safeEndpoint(response.url)}. The API must return JSON.`,
    );
  }

  if (!response.ok) {
    throw new Error(apiErrorMessage(payload, `${operation} failed with HTTP ${response.status}.`));
  }

  return payload as T;
}
