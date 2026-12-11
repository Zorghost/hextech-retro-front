/**
 * Rate Limiting Utility
 * 
 * This module provides rate limiting for API endpoints.
 * 
 * Development: Uses in-memory storage (not suitable for distributed systems)
 * Production: Use with Redis via environment variable REDIS_URL
 * 
 * For Redis-based rate limiting:
 * 1. Install: npm install @upstash/ratelimit redis
 * 2. Set REDIS_URL in environment
 * 
 * Example:
 *   export REDIS_URL="redis://default:password@host:port"
 */

const RATE_LIMITS = new Map(); // In-memory store (dev only)

/**
 * Create a rate limiter for an identifier
 * @param {string} identifier - Unique identifier (IP, user ID, email, etc.)
 * @param {number} maxRequests - Maximum requests allowed
 * @param {number} windowMs - Time window in milliseconds
 * @returns {Promise<{success: boolean, remaining: number, resetTime: number}>}
 */
export async function checkRateLimit(identifier, maxRequests = 10, windowMs = 60000) {
  const now = Date.now();
  const key = `ratelimit:${identifier}`;

  if (!RATE_LIMITS.has(key)) {
    RATE_LIMITS.set(key, { count: 0, resetTime: now + windowMs });
  }

  const limit = RATE_LIMITS.get(key);

  // Reset if window has passed
  if (now >= limit.resetTime) {
    limit.count = 0;
    limit.resetTime = now + windowMs;
  }

  limit.count += 1;
  const remaining = Math.max(0, maxRequests - limit.count);
  const success = limit.count <= maxRequests;

  return {
    success,
    remaining,
    resetTime: limit.resetTime,
  };
}

/**
 * Read a limit without counting a request against it.
 * Use with recordRateLimitHit() to count only some outcomes (e.g. failed logins).
 */
export async function peekRateLimit(identifier, maxRequests = 10) {
  const now = Date.now();
  const limit = RATE_LIMITS.get(`ratelimit:${identifier}`);

  if (!limit || now >= limit.resetTime) {
    return { success: true, remaining: maxRequests, resetTime: now };
  }

  return {
    success: limit.count < maxRequests,
    remaining: Math.max(0, maxRequests - limit.count),
    resetTime: limit.resetTime,
  };
}

/**
 * Count one request against a limit (same counter as checkRateLimit).
 */
export async function recordRateLimitHit(identifier, maxRequests = 10, windowMs = 60000) {
  return checkRateLimit(identifier, maxRequests, windowMs);
}

/**
 * Clear a limit, e.g. after a successful login.
 */
export async function resetRateLimit(identifier) {
  RATE_LIMITS.delete(`ratelimit:${identifier}`);
}

/**
 * Get rate limit headers for response
 */
export function getRateLimitHeaders(result, maxRequests, includeRetryAfter = false) {
  const headers = {
    "X-RateLimit-Limit": String(maxRequests),
    "X-RateLimit-Remaining": result.remaining.toString(),
    "X-RateLimit-Reset": Math.ceil(result.resetTime / 1000).toString(),
  };

  if (includeRetryAfter) {
    headers["Retry-After"] = String(Math.max(1, Math.ceil((result.resetTime - Date.now()) / 1000)));
  }

  return headers;
}

function getTrustedProxyHops(headers) {
  const configured = Number.parseInt(process.env.TRUSTED_PROXY_HOPS || "", 10);
  if (Number.isInteger(configured) && configured > 0) {
    return configured;
  }

  // Not configured: Cloud Run's front end appends one entry (the address that connected to
  // it). Behind Cloudflare that address is a Cloudflare edge, and the visitor's address is
  // the entry Cloudflare appended just before it.
  return headers.get("cf-connecting-ip") ? 2 : 1;
}

/**
 * Extract client identifier (IP address)
 *
 * Each proxy appends the address it received the request from to X-Forwarded-For, so only
 * the right-most entries were written by infrastructure we trust. The left-most entries
 * are whatever the client sent, so using them would let anyone pick their own rate-limit
 * bucket. TRUSTED_PROXY_HOPS is the number of proxies in front of the app that append an
 * entry: 1 for Cloud Run alone, 2 behind Cloudflare or a Google external load balancer.
 */
export function getClientIp(request) {
  const headers = request.headers;
  const forwarded = headers.get("x-forwarded-for");

  if (forwarded) {
    const entries = forwarded
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);

    if (entries.length > 0) {
      const hops = getTrustedProxyHops(headers);
      return entries[Math.max(0, entries.length - hops)];
    }
  }

  const ip = headers.get("x-real-ip");
  if (ip) {
    return ip.trim();
  }
  return headers.get("cf-connecting-ip") || "unknown";
}

/**
 * Cleanup old entries from in-memory store (called periodically)
 */
export function cleanupRateLimitStore() {
  const now = Date.now();
  let cleaned = 0;

  for (const [key, value] of RATE_LIMITS.entries()) {
    if (now >= value.resetTime + 3600000) {
      // Remove if older than 1 hour past reset
      RATE_LIMITS.delete(key);
      cleaned++;
    }
  }

  if (cleaned > 0) {
    console.log(`Rate limit store cleanup: removed ${cleaned} old entries`);
  }
}

// Cleanup store every hour
if (typeof window === "undefined") {
  setInterval(cleanupRateLimitStore, 3600000);
}
