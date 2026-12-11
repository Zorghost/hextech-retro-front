import { getGcsImage, getGcsObject, getGcsObjectMetadata } from "@/lib/gcsStorage";
import { Readable } from "node:stream";

export const runtime = "nodejs";

// This is intentionally NOT a general purpose proxy.
// Only allow known public asset prefixes to prevent open-proxy abuse.
const ALLOWED_TOP_LEVEL_PREFIXES = new Set(["category", "thumbnail", "rom"]);

// Cloud Run rejects non-streamed responses above 32 MiB. Only send Content-Length for ROMs
// below that, so larger ROMs are streamed with chunked transfer encoding instead.
const MAX_ROM_CONTENT_LENGTH_BYTES = 32 * 1024 * 1024 - 64 * 1024;

// ROM object keys are random UUIDs and never reused, so they can be cached for a long time.
const ROM_CACHE_CONTROL = "public, max-age=86400, stale-while-revalidate=604800";
const IMAGE_CACHE_CONTROL = "public, max-age=300, stale-while-revalidate=86400";
const NO_STORE = "no-store, no-cache, must-revalidate";

function resolveObjectKey(params) {
  const keyParts = Array.isArray(params?.key) ? params.key : [params?.key].filter(Boolean);

  if (keyParts.length < 2) {
    return { response: new Response("Not found", { status: 404 }) };
  }

  if (keyParts.some((part) => part === ".." || part.includes(".."))) {
    return { response: new Response("Bad request", { status: 400 }) };
  }

  const topLevel = keyParts[0];
  if (!ALLOWED_TOP_LEVEL_PREFIXES.has(topLevel)) {
    return { response: new Response("Not found", { status: 404 }) };
  }

  return { topLevel, objectKey: keyParts.join("/") };
}

function buildRomHeaders({ contentType, contentLength }) {
  const headers = new Headers();
  headers.set("Content-Type", contentType || "application/octet-stream");
  headers.set("Cache-Control", ROM_CACHE_CONTROL);

  const size = Number(contentLength);
  if (Number.isFinite(size) && size > 0 && size <= MAX_ROM_CONTENT_LENGTH_BYTES) {
    headers.set("Content-Length", String(size));
  }

  return headers;
}

function errorResponse(error) {
  // Avoid leaking credentials/config; log server-side.
  console.error("GCS asset proxy error", { message: error?.message });

  if (error?.code === "GCS_READ_TIMEOUT") {
    return new Response("Asset retrieval timed out", {
      status: 504,
      headers: { "Cache-Control": NO_STORE, "Retry-After": "5" },
    });
  }

  const name = (error?.name || "").toString();
  if (name === "NoSuchKey" || name === "NotFound" || error?.code === 404) {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": NO_STORE } });
  }

  // Invalid credentials, missing permissions, or any other upstream error.
  return new Response("Upstream error", { status: 502, headers: { "Cache-Control": NO_STORE } });
}

export async function GET(_request, { params }) {
  try {
    const { response, topLevel, objectKey } = resolveObjectKey(params);
    if (response) return response;

    if (topLevel === "rom") {
      // Stream ROMs from our own origin. Redirecting to a signed GCS URL would make the
      // download cross-origin, which fails without a CORS policy on the bucket.
      const result = await getGcsObject(objectKey);
      return new Response(Readable.toWeb(result.body), {
        status: 200,
        headers: buildRomHeaders(result),
      });
    }

    const result = await getGcsImage(objectKey);

    const headers = new Headers();
    if (result.contentType) headers.set("Content-Type", result.contentType);
    if (result.contentLength) headers.set("Content-Length", String(result.contentLength));

    // Cache successful responses for a while, but avoid treating them as immutable if the
    // underlying object may change or the same key is re-used during replacement operations.
    headers.set("Cache-Control", IMAGE_CACHE_CONTROL);

    const body = Buffer.isBuffer(result.body) ? result.body : Readable.toWeb(result.body);
    return new Response(body, { status: 200, headers });
  } catch (error) {
    return errorResponse(error);
  }
}

// EmulatorJS sends a HEAD request before downloading a ROM, to check its browser cache.
// Answer it from metadata only, so the object is not downloaded twice.
export async function HEAD(_request, { params }) {
  try {
    const { response, objectKey } = resolveObjectKey(params);
    if (response) return new Response(null, { status: response.status });

    const metadata = await getGcsObjectMetadata(objectKey);
    const headers = buildRomHeaders(metadata);
    if (!objectKey.startsWith("rom/")) {
      headers.set("Cache-Control", IMAGE_CACHE_CONTROL);
    }

    return new Response(null, { status: 200, headers });
  } catch (error) {
    const fallback = errorResponse(error);
    return new Response(null, { status: fallback.status, headers: fallback.headers });
  }
}
