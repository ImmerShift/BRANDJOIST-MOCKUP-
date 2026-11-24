import crypto from 'crypto';

const DEFAULT_TOLERANCE_SECONDS = 300; // 5-minute replay window

/**
 * Verifies a Stripe `Stripe-Signature` header (`t=<ts>,v1=<hex>`) against the exact raw body
 * using HMAC-SHA256 and constant-time buffer comparison (`crypto.timingSafeEqual`).
 */
export function verifyStripeWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined,
  webhookSecret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
  toleranceSeconds: number = DEFAULT_TOLERANCE_SECONDS
): { ok: true; timestamp: number } | { ok: false; error: string } {
  const secret = webhookSecret.trim();
  if (!secret) {
    return { ok: false, error: 'Stripe webhook secret is not configured.' };
  }
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { ok: false, error: 'Missing Stripe-Signature header.' };
  }

  let timestamp = 0;
  const v1Signatures: string[] = [];

  for (const part of signatureHeader.split(',')) {
    const [k, v] = part.split('=');
    if (!k || !v) continue;
    const key = k.trim();
    const val = v.trim();
    if (key === 't') {
      const parsed = Number(val);
      if (Number.isInteger(parsed) && parsed > 0) timestamp = parsed;
    } else if (key === 'v1' && /^[a-f0-9]{64}$/i.test(val)) {
      v1Signatures.push(val.toLowerCase());
    }
  }

  if (!timestamp || v1Signatures.length === 0) {
    return { ok: false, error: 'Malformed Stripe-Signature header.' };
  }

  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    return { ok: false, error: 'Stripe webhook timestamp is outside the 5-minute replay tolerance.' };
  }

  const bodyText = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${bodyText}`, 'utf8')
    .digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  for (const candidate of v1Signatures) {
    const candBuf = Buffer.from(candidate, 'hex');
    if (candBuf.length === expectedBuf.length && crypto.timingSafeEqual(candBuf, expectedBuf)) {
      return { ok: true, timestamp };
    }
  }

  return { ok: false, error: 'Stripe webhook signature verification failed.' };
}

/**
 * Generates a valid `Stripe-Signature` header for deterministic unit tests.
 */
export function signStripeTestHeader(
  rawBody: string,
  webhookSecret: string,
  timestamp: number = Math.floor(Date.now() / 1000)
): string {
  const sig = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${timestamp}.${rawBody}`, 'utf8')
    .digest('hex');
  return `t=${timestamp},v1=${sig}`;
}
