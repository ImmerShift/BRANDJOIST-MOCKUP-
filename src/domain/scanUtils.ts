import type { ScanFinding } from './types.ts';

export interface ValidatedScanUrl {
  ok: true;
  url: URL;
  normalizedUrl: string;
}

export interface InvalidScanUrl {
  ok: false;
  error: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
]);

/**
 * Checks whether an IPv4 or IPv6 literal falls in loopback, private, link-local,
 * carrier-grade NAT, documentation, multicast, or cloud metadata ranges.
 */
export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (ip.startsWith('::ffff:')) {
    const v4Part = ip.slice(7);
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v4Part)) {
      return isPrivateOrReservedIp(v4Part);
    }
    return true;
  }

  // IPv4 check
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8 private
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
    if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
    if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  // IPv6 check
  if (ip.includes(':')) {
    if (ip === '::' || ip === '::1') return true;
    const firstHextet = ip.split(':')[0] || '0';
    const val = parseInt(firstHextet, 16);
    if (Number.isNaN(val)) return true;
    // fc00::/7 unique local
    if ((val & 0xfe00) === 0xfc00) return true;
    // fe80::/10 link-local
    if ((val & 0xffc0) === 0xfe80) return true;
    // ff00::/8 multicast
    if ((val & 0xff00) === 0xff00) return true;
    return false;
  }

  return true;
}

/**
 * Strictly validates a user-submitted public website URL before any outbound fetch.
 */
export function validatePublicScanUrl(rawInput: string): ValidatedScanUrl | InvalidScanUrl {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a public website address (for example, https://example.com).' };
  }
  if (trimmed.length > 500) {
    return { ok: false, error: 'Website address is too long.' };
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'That does not look like a valid website address.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only public http:// and https:// website addresses can be scanned.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Website addresses with embedded usernames or passwords are not allowed.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || BLOCKED_HOSTNAMES.has(host)) {
    return {
      ok: false,
      error: 'Local, internal, or private network addresses cannot be scanned. Use a public website.',
    };
  }

  if (
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.endsWith('.lan') ||
    host.endsWith('.home')
  ) {
    return {
      ok: false,
      error: 'Internal or local network hostnames cannot be scanned. Use a public website.',
    };
  }

  // Reject raw IPv4, integer IPs, or IPv6 literals targeting private space (or any raw IP literal)
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    return { ok: false, error: 'Use a public domain name instead of a numeric host address.' };
  }

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
    if (isPrivateOrReservedIp(host)) {
      return {
        ok: false,
        error: 'Private, loopback, or reserved network addresses are blocked for safety.',
      };
    }
  }

  if (!host.includes('.')) {
    return { ok: false, error: 'Enter a full public domain name (such as yourbrand.com).' };
  }

  // Only allow standard HTTP(S) ports
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    return { ok: false, error: 'Public Scan only checks standard web ports (80 and 443).' };
  }

  parsed.hash = '';
  return {
    ok: true,
    url: parsed,
    normalizedUrl: parsed.toString(),
  };
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '));
}

/**
 * Pure deterministic public HTML signal extractor (SRS Ch. 18).
 * Inspects only public HTML structure and maps observed findings to Seed Brand Heart items.
 */
export function extractPublicSignalsFromHtml(
  html: string,
  finalUrl: string,
  httpStatus = 200
): { pageTitle: string; metaDescription: string; findings: ScanFinding[] } {
  const safeHtml = html.slice(0, 512_000);
  const isHttps = finalUrl.toLowerCase().startsWith('https://');

  const titleMatch = safeHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleMatch ? stripTags(titleMatch[1]).slice(0, 140) : '';

  const metaDescMatch =
    safeHtml.match(
      /<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["'][^>]*>/i
    ) ||
    safeHtml.match(
      /<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["'][^>]*>/i
    );
  const metaDescription = metaDescMatch ? decodeHtmlEntities(metaDescMatch[1]).slice(0, 260) : '';

  const hasViewport = /<meta[^>]+name=["']viewport["'][^>]*>/i.test(safeHtml);
  const hasFavicon = /<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]*>/i.test(safeHtml);

  const h1Match = safeHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const h1Text = h1Match ? stripTags(h1Match[1]).slice(0, 140) : '';

  const imgTags = safeHtml.match(/<img\b[^>]*>/gi) ?? [];
  const imgWithAlt = imgTags.filter((tag) => /\balt=["'][^"']+["']/i.test(tag)).length;

  const hasPrivacyLink =
    /<a\b[^>]*href=["'][^"']*(privacy|privasi|data-protection|cookie|terms)[^"']*["'][^>]*>/i.test(
      safeHtml
    ) || /\bprivacy policy\b|\bprivacy notice\b/i.test(safeHtml);

  const hasMailtoOrTel =
    /href=["'](mailto:|tel:)[^"']+["']/i.test(safeHtml) ||
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(safeHtml) ||
    /\bcontact\b|\baddress\b|\bphone\b|\bwhatsapp\b/i.test(safeHtml);

  const hasActionOrSocial =
    /<a\b[^>]*href=["'][^"']*(book|order|contact|reserve|shop|instagram|facebook|linkedin|youtube|maps\.google)[^"']*["'][^>]*>/i.test(
      safeHtml
    ) || /<button\b/i.test(safeHtml);

  const findings: ScanFinding[] = [];

  // 1. Live Website (p5-02)
  findings.push({
    id: 'sig-website-live',
    signalKey: 'website_live',
    title: 'Public website is reachable',
    status: httpStatus >= 200 && httpStatus < 400 ? 'found' : 'warning',
    summary:
      httpStatus >= 200 && httpStatus < 400
        ? `Public homepage responded with HTTP ${httpStatus}${pageTitle ? ` ("${pageTitle}")` : ''}.`
        : `Website responded with HTTP ${httpStatus}. Check that the main public page opens cleanly.`,
    evidenceSnippet: pageTitle ? `Title: ${pageTitle}` : `HTTP ${httpStatus} at ${finalUrl}`,
    sourceUrl: finalUrl,
    suggestedItemId: 'p5-02',
    suggestedPillarId: 'technology',
    suggestedAnswer: pageTitle
      ? `Public website live at ${finalUrl} with title "${pageTitle}".`
      : `Public website live at ${finalUrl}.`,
    factTag: 'verified',
  });

  // 2. HTTPS Active (p5-04)
  findings.push({
    id: 'sig-https',
    signalKey: 'https_active',
    title: isHttps ? 'Website uses HTTPS encryption' : 'Website is not serving over HTTPS',
    status: isHttps ? 'found' : 'missing',
    summary: isHttps
      ? 'The final public address loaded securely over HTTPS.'
      : 'The scanned address loaded over plain HTTP. Turn on HTTPS so visitors see a secure connection.',
    evidenceSnippet: finalUrl,
    sourceUrl: finalUrl,
    suggestedItemId: 'p5-04',
    suggestedPillarId: 'technology',
    suggestedAnswer: isHttps
      ? `HTTPS certificate active and verified on ${finalUrl}.`
      : `Needs HTTPS setup on ${finalUrl}.`,
    factTag: 'verified',
  });

  // 3. Mobile Viewport (p5-05)
  findings.push({
    id: 'sig-mobile-viewport',
    signalKey: 'mobile_viewport',
    title: hasViewport ? 'Mobile viewport tag present' : 'Missing mobile viewport tag',
    status: hasViewport ? 'found' : 'warning',
    summary: hasViewport
      ? 'Found a responsive viewport meta tag so phone browsers can scale the page properly.'
      : 'No viewport meta tag detected. Pages without it often appear zoomed out or cramped on phones.',
    evidenceSnippet: hasViewport
      ? '<meta name="viewport" ...> detected in page head'
      : 'No viewport meta tag found in HTML head',
    sourceUrl: finalUrl,
    suggestedItemId: 'p5-05',
    suggestedPillarId: 'technology',
    suggestedAnswer: hasViewport
      ? `Mobile viewport meta tag confirmed on ${finalUrl}.`
      : `Mobile viewport tag missing on ${finalUrl}; needs phone readability check.`,
    factTag: 'verified',
  });

  // 4. Title & Meta Positioning Summary (p1-09)
  findings.push({
    id: 'sig-title-meta',
    signalKey: 'page_title_meta',
    title:
      pageTitle && metaDescription
        ? 'Clear public title and summary found'
        : pageTitle
          ? 'Page title found, meta description missing'
          : 'Missing public title and summary',
    status: pageTitle && metaDescription ? 'found' : pageTitle ? 'warning' : 'missing',
    summary: metaDescription
      ? `Public description reads: "${metaDescription}"`
      : pageTitle
        ? `Found title "${pageTitle}", but no meta description was set for search previews.`
        : 'No page title or meta description was found in the public page head.',
    evidenceSnippet: metaDescription || pageTitle || 'No <title> or meta description detected',
    sourceUrl: finalUrl,
    suggestedItemId: 'p1-09',
    suggestedPillarId: 'core_story',
    suggestedAnswer: metaDescription
      ? `${pageTitle ? `${pageTitle} — ` : ''}${metaDescription}`
      : pageTitle || `Public one-line positioning not yet published on ${finalUrl}.`,
    factTag: 'verified',
  });

  // 5. Basic Accessibility Signals (p5-08)
  const altRatioOk = imgTags.length === 0 || imgWithAlt / imgTags.length >= 0.7;
  const a11yGood = Boolean(pageTitle) && Boolean(h1Text) && altRatioOk;
  findings.push({
    id: 'sig-accessibility',
    signalKey: 'accessibility_basics',
    title: a11yGood ? 'Basic heading and image text checks passed' : 'Accessibility basics need attention',
    status: a11yGood ? 'found' : 'warning',
    summary: a11yGood
      ? `Found main heading ("${h1Text}") and ${imgTags.length === 0 ? 'clean text structure' : `${imgWithAlt} of ${imgTags.length} images with alt text`}.`
      : `Main heading: ${h1Text ? `"${h1Text}"` : 'missing'}. Images with alt text: ${imgWithAlt}/${imgTags.length}.`,
    evidenceSnippet: `H1: ${h1Text || 'none'} · Images with alt: ${imgWithAlt}/${imgTags.length}`,
    sourceUrl: finalUrl,
    suggestedItemId: 'p5-08',
    suggestedPillarId: 'technology',
    suggestedAnswer: `Public scan checked H1 (${h1Text || 'missing'}) and image alt text (${imgWithAlt}/${imgTags.length} images) on ${finalUrl}.`,
    factTag: 'verified',
  });

  // 6. Browser Tab / Square Icon (p2-03)
  findings.push({
    id: 'sig-favicon',
    signalKey: 'favicon_present',
    title: hasFavicon ? 'Browser icon (favicon) linked' : 'No browser icon (favicon) link found',
    status: hasFavicon ? 'found' : 'warning',
    summary: hasFavicon
      ? 'A browser tab / icon link is present in the page head.'
      : 'No icon link tag was detected in HTML head; adding a crisp square mark improves browser and bookmark recognition.',
    evidenceSnippet: hasFavicon ? '<link rel="icon"> detected' : 'No <link rel="icon"> found',
    sourceUrl: finalUrl,
    suggestedItemId: 'p2-03',
    suggestedPillarId: 'visual_identity',
    suggestedAnswer: hasFavicon
      ? `Square browser icon (favicon) linked in public page head at ${finalUrl}.`
      : `Favicon link not yet configured on ${finalUrl}.`,
    factTag: 'verified',
  });

  // 7. Privacy / Guest Data Notice (p8-04)
  findings.push({
    id: 'sig-privacy',
    signalKey: 'privacy_notice',
    title: hasPrivacyLink ? 'Privacy or policy link visible' : 'No privacy notice link detected',
    status: hasPrivacyLink ? 'found' : 'missing',
    summary: hasPrivacyLink
      ? 'Detected a visible privacy or policy notice link on the public page.'
      : 'Could not find a link to a privacy notice on this page. Publishing a plain-language notice builds visitor trust.',
    evidenceSnippet: hasPrivacyLink
      ? 'Privacy / policy reference found on page'
      : 'No privacy notice link detected in public HTML',
    sourceUrl: finalUrl,
    suggestedItemId: 'p8-04',
    suggestedPillarId: 'security_trust',
    suggestedAnswer: hasPrivacyLink
      ? `Public privacy / policy notice link detected on ${finalUrl}.`
      : `No public privacy notice link detected yet on ${finalUrl}.`,
    factTag: 'verified',
  });

  // 8. Visible Contact / Trust Details (p8-06)
  findings.push({
    id: 'sig-contact',
    signalKey: 'contact_visible',
    title: hasMailtoOrTel ? 'Public contact signals visible' : 'Limited public contact details detected',
    status: hasMailtoOrTel ? 'found' : 'warning',
    summary: hasMailtoOrTel
      ? 'Detected public contact details (email, phone, or contact wording) on the page.'
      : 'Did not spot a clear email, phone number, or contact link in the initial HTML.',
    evidenceSnippet: hasMailtoOrTel
      ? 'Email, phone, or contact text detected'
      : 'No direct email/phone link spotted in initial HTML',
    sourceUrl: finalUrl,
    suggestedItemId: 'p8-06',
    suggestedPillarId: 'security_trust',
    suggestedAnswer: hasMailtoOrTel
      ? `Public contact details visible on ${finalUrl}.`
      : `Direct contact details need to be easier to spot on ${finalUrl}.`,
    factTag: 'verified',
  });

  // 9. Clear Next-Step Action or Social Link (p4-05)
  findings.push({
    id: 'sig-action-cta',
    signalKey: 'social_or_cta',
    title: hasActionOrSocial ? 'Visitor next-step link or button detected' : 'No clear booking/contact action link detected',
    status: hasActionOrSocial ? 'found' : 'warning',
    summary: hasActionOrSocial
      ? 'Found an interactive button or direct booking, contact, or public profile link.'
      : 'No obvious booking, order, contact, or public profile link was found on the landing page.',
    evidenceSnippet: hasActionOrSocial
      ? 'Action button or direct link detected'
      : 'No booking/contact CTA link found',
    sourceUrl: finalUrl,
    suggestedItemId: 'p4-05',
    suggestedPillarId: 'market_plan',
    suggestedAnswer: hasActionOrSocial
      ? `Direct visitor next-step action link confirmed on ${finalUrl}.`
      : `Landing page at ${finalUrl} needs a clearer direct booking or inquiry link.`,
    factTag: 'verified',
  });

  return { pageTitle, metaDescription, findings };
}
