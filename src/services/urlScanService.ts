import type { UrlBootstrapResult } from '../domain/urlBootstrap';

export interface UrlScanServiceError {
  ok: false;
  error: string;
}

export type UrlScanServiceResponse = UrlBootstrapResult | UrlScanServiceError;

export interface ScanWebsiteOptions {
  useAi?: boolean;
  signal?: AbortSignal;
}

/**
 * Calls the BrandJoist backend URL onboarding scanner to extract public metadata,
 * brand colors, typography, social links, and 15-25 pre-filled Seed Parts with
 * verifiable proof signals.
 */
export async function scanWebsiteForBrandBootstrap(
  rawUrl: string,
  options: ScanWebsiteOptions = {}
): Promise<UrlScanServiceResponse> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Enter your public website address first, like https://yourbrand.com.',
    };
  }

  try {
    const response = await fetch('/api/onboarding/bootstrap-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: trimmed,
        useAi: options.useAi !== false,
      }),
      signal: options.signal,
    });

    const data = (await response.json()) as UrlBootstrapResult | { ok: false; error?: string };
    if (!response.ok || !data.ok) {
      return {
        ok: false,
        error:
          'error' in data && data.error
            ? data.error
            : "We couldn't scan that website right now. Check the link or start from scratch.",
      };
    }

    return data;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'Website scan was canceled.' };
    }
    return {
      ok: false,
      error:
        "We couldn't reach the website scanner right now. Try again in a moment or switch to Start from Scratch.",
    };
  }
}
