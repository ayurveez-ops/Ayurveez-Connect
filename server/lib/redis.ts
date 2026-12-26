import { Redis } from '@upstash/redis';

export interface YoupiPaymentEvent {
  bookingId: string;
  ownerUid?: string;
  sessionId?: string;
  event?: string;
  deliveryId?: string;
  status: string;
  utr?: string;
  amountPaise?: number;
  amountMismatch?: boolean;
  updatedAtMs: number;
}

export interface AmountLockRecord {
  bookingId: string;
  expiresAtMs: number;
}

const AMOUNT_LOCK_TTL_SEC = 48 * 60 * 60; // 48 hours
const YOUPI_EVENT_TTL_SEC = 30 * 24 * 60 * 60; // 30 days
const WEBHOOK_DELIVERY_TTL_SEC = 7 * 24 * 60 * 60; // 7 days
const WELCOME_DEDUPE_TTL_SEC = 365 * 24 * 60 * 60; // 1 year
const YOUPI_EVENT_INDEX_KEY = 'avz:youpi:events:index';

let cachedClient: Redis | null = null;

// Local dev-only fallback when Upstash env vars are not injected in AI Studio preview.
// On Vercel or NODE_ENV=production, Redis is strictly required and never falls back to memory.
const devAmountLocks = new Map<string, AmountLockRecord>();
const devYoupiEvents = new Map<string, YoupiPaymentEvent>();
const devWebhookDeliveries = new Map<string, number>();
const devWelcomeKeys = new Set<string>();

function isServerlessOrProduction(): boolean {
  return process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
}

export function isRedisConfigured(): boolean {
  return Boolean(
    (process.env.UPSTASH_REDIS_REST_URL || '').trim() &&
      (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim()
  );
}

function getRedisClient(): Redis | null {
  if (!isRedisConfigured()) return null;
  if (!cachedClient) {
    cachedClient = new Redis({
      url: (process.env.UPSTASH_REDIS_REST_URL || '').trim(),
      token: (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim(),
    });
  }
  return cachedClient;
}

function ensureStoreAvailable(): Redis | null {
  const redis = getRedisClient();
  if (redis) return redis;
  if (isServerlessOrProduction()) {
    throw new Error(
      'Persistent Redis storage is not configured. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in environment variables.'
    );
  }
  return null;
}

function amountLockKey(roundedBaseRupees: number, paise: number): string {
  return `avz:amtlock:${roundedBaseRupees}:${paise}`;
}

function youpiEventKey(bookingId: string): string {
  return `avz:youpi:event:${bookingId}`;
}

function webhookDeliveryKey(deliveryId: string): string {
  return `avz:youpi:delivery:${deliveryId}`;
}

function welcomeKey(dedupeKey: string): string {
  return `avz:welcome:${dedupeKey}`;
}

export async function getActivePaiseSet(roundedBaseRupees: number): Promise<Set<number>> {
  const redis = ensureStoreAvailable();
  const active = new Set<number>();

  if (redis) {
    const keys: string[] = [];
    for (let p = 1; p <= 99; p++) {
      keys.push(amountLockKey(roundedBaseRupees, p));
    }
    const values = await redis.mget<(AmountLockRecord | string | null)[]>(...keys);
    const nowMs = Date.now();
    for (let i = 0; i < values.length; i++) {
      const val = values[i];
      if (!val) continue;
      const parsed =
        typeof val === 'string'
          ? (JSON.parse(val) as Partial<AmountLockRecord>)
          : (val as Partial<AmountLockRecord>);
      if (typeof parsed.expiresAtMs !== 'number' || parsed.expiresAtMs > nowMs) {
        active.add(i + 1);
      }
    }
    return active;
  }

  const nowMs = Date.now();
  for (let p = 1; p <= 99; p++) {
    const key = amountLockKey(roundedBaseRupees, p);
    const entry = devAmountLocks.get(key);
    if (!entry) continue;
    if (entry.expiresAtMs <= nowMs) {
      devAmountLocks.delete(key);
    } else {
      active.add(p);
    }
  }
  return active;
}

/**
 * Atomically reserves a unique paise value for 48 hours using SET NX EX.
 * Returns true if reserved, false if another concurrent booking already claimed it.
 */
export async function acquireAmountLock(
  roundedBaseRupees: number,
  paise: number,
  bookingId: string,
  expiresAtMs: number
): Promise<boolean> {
  const redis = ensureStoreAvailable();
  const key = amountLockKey(roundedBaseRupees, paise);
  const record: AmountLockRecord = { bookingId, expiresAtMs };

  if (redis) {
    const result = await redis.set(key, record, {
      nx: true,
      ex: AMOUNT_LOCK_TTL_SEC,
    });
    return result === 'OK';
  }

  const existing = devAmountLocks.get(key);
  if (existing && existing.expiresAtMs > Date.now()) {
    return false;
  }
  devAmountLocks.set(key, record);
  return true;
}

export async function saveYoupiEvent(event: YoupiPaymentEvent): Promise<void> {
  const redis = ensureStoreAvailable();
  const key = youpiEventKey(event.bookingId);
  if (redis) {
    await redis.set(key, event, { ex: YOUPI_EVENT_TTL_SEC });
    await redis.zadd(YOUPI_EVENT_INDEX_KEY, {
      score: event.updatedAtMs || Date.now(),
      member: event.bookingId,
    });
    return;
  }
  devYoupiEvents.set(key, event);
}

export async function listYoupiEvents(limitCount = 100): Promise<YoupiPaymentEvent[]> {
  const safeLimit = Math.max(1, Math.min(200, Math.round(limitCount)));
  const redis = ensureStoreAvailable();
  if (redis) {
    const ids = await redis.zrange<string[]>(YOUPI_EVENT_INDEX_KEY, 0, safeLimit - 1, {
      rev: true,
    });
    if (!ids || ids.length === 0) return [];
    const keys = ids.map((id) => youpiEventKey(id));
    const values = await redis.mget<(YoupiPaymentEvent | string | null)[]>(...keys);
    const out: YoupiPaymentEvent[] = [];
    for (const val of values) {
      if (!val) continue;
      if (typeof val === 'string') {
        try {
          out.push(JSON.parse(val) as YoupiPaymentEvent);
        } catch {
          // ignore malformed entry
        }
      } else {
        out.push(val);
      }
    }
    return out.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  }
  return Array.from(devYoupiEvents.values())
    .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0))
    .slice(0, safeLimit);
}

export async function getYoupiEvent(bookingId: string): Promise<YoupiPaymentEvent | null> {
  const redis = ensureStoreAvailable();
  const key = youpiEventKey(bookingId);
  if (redis) {
    const val = await redis.get<YoupiPaymentEvent | string | null>(key);
    if (!val) return null;
    if (typeof val === 'string') {
      try {
        return JSON.parse(val) as YoupiPaymentEvent;
      } catch {
        return null;
      }
    }
    return val;
  }
  return devYoupiEvents.get(key) || null;
}

/**
 * Atomically claims a YouPI webhook delivery ID for 7 days to guarantee idempotency.
 * Returns true if this is the first time processing this delivery ID, false if duplicate.
 */
export async function claimWebhookDelivery(deliveryId: string): Promise<boolean> {
  const cleanId = deliveryId.trim().slice(0, 128);
  if (!cleanId) return true;
  const redis = ensureStoreAvailable();
  const key = webhookDeliveryKey(cleanId);
  if (redis) {
    const result = await redis.set(key, '1', {
      nx: true,
      ex: WEBHOOK_DELIVERY_TTL_SEC,
    });
    return result === 'OK';
  }
  const nowMs = Date.now();
  const existingExp = devWebhookDeliveries.get(key);
  if (existingExp && existingExp > nowMs) return false;
  devWebhookDeliveries.set(key, nowMs + WEBHOOK_DELIVERY_TTL_SEC * 1000);
  return true;
}

export async function releaseWebhookDelivery(deliveryId: string): Promise<void> {
  const cleanId = deliveryId.trim().slice(0, 128);
  if (!cleanId) return;
  const redis = ensureStoreAvailable();
  const key = webhookDeliveryKey(cleanId);
  if (redis) {
    await redis.del(key);
    return;
  }
  devWebhookDeliveries.delete(key);
}

export async function hasWelcomeEmailBeenSent(dedupeKey: string): Promise<boolean> {
  const redis = getRedisClient();
  const key = welcomeKey(dedupeKey);
  if (redis) {
    const val = await redis.get(key);
    return Boolean(val);
  }
  return devWelcomeKeys.has(key);
}

export async function markWelcomeEmailSent(dedupeKey: string): Promise<void> {
  const redis = getRedisClient();
  const key = welcomeKey(dedupeKey);
  if (redis) {
    await redis.set(key, '1', { ex: WELCOME_DEDUPE_TTL_SEC });
    return;
  }
  devWelcomeKeys.add(key);
}
