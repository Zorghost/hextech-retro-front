import { getGcsImage, getGcsObject, getGcsObjectMetadata } from "@/lib/gcsStorage";
import { pipeline } from "node:stream/promises";

// This is a Pages Router API route on purpose: do not move it to src/app. Next.js removes
// Content-Length from App Router route handler responses, and EmulatorJS needs that header:
// without it, it never caches a ROM in the browser and downloads it again on every play.

export const config = {
  // ROMs are much larger than the 4 MB above which Next.js logs a warning.
  api: { responseLimit: false },
};

// This is intentionally NOT a general purpose proxy.
// Only allow known public asset prefixes to prevent open-proxy abuse.
const ALLOWED_TOP_LEVEL_PREFIXES = new Set(["category", "thumbnail", "rom"]);

// Cloud Run rejects non-streamed responses above 32 MiB. Only send Content-Length for ROMs
// below that, so larger ROMs are streamed with chunked transfer encoding instead.
const MAX_ROM_CONTENT_LENGTH_BYTES = 32 * 1024 * 1024 - 64 * 1024;

// ROM object keys are random UUIDs and never reused, so they can be cached for a long time.
const ROM_CACHE_CONTROL = "public, max-age=86400, stale-while-revalidate=604800";
// Cache images for a while, but avoid treating them as immutable if the underlying object
// may change or the same key is re-used during replacement operations.
const IMAGE_CACHE_CONTROL = "public, max-age=300, stale-while-revalidate=86400";
const NO_STORE = "no-store, no-cache, must-revalidate";

function resolveObjectKey(key) {
  const keyParts = Array.isArray(key) ? key : [key].filter(Boolean);

  if (keyParts.length < 2) {
    return { status: 404, message: "Not found" };
  }

  if (keyParts.some((part) => part.includes(".."))) {
    return { status: 400, message: "Bad request" };
  }

  const topLevel = keyParts[0];
  if (!ALLOWED_TOP_LEVEL_PREFIXES.has(topLevel)) {
    return { status: 404, message: "Not found" };
  }

  return { isRom: topLevel === "rom", objectKey: keyParts.join("/") };
}

function sendText(res, status, message) {
  res.status(status);
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.end(message);
}

function setAssetHeaders(res, { contentType, contentLength }, isRom) {
  res.setHeader("Content-Type", contentType || "application/octet-stream");
  res.setHeader("Cache-Control", isRom ? ROM_CACHE_CONTROL : IMAGE_CACHE_CONTROL);

  const size = Number(contentLength);
  if (Number.isFinite(size) && size > 0 && (!isRom || size <= MAX_ROM_CONTENT_LENGTH_BYTES)) {
    res.setHeader("Content-Length", String(size));
  }
}

function sendError(res, error) {
  // Avoid leaking credentials/config; log server-side.
  console.error("GCS asset proxy error", { message: error?.message });

  res.setHeader("Cache-Control", NO_STORE);

  if (error?.code === "GCS_READ_TIMEOUT") {
    res.setHeader("Retry-After", "5");
    sendText(res, 504, "Asset retrieval timed out");
    return;
  }

  const name = (error?.name || "").toString();
  if (name === "NoSuchKey" || name === "NotFound" || error?.code === 404) {
    sendText(res, 404, "Not found");
    return;
  }

  // Invalid credentials, missing permissions, or any other upstream error.
  sendText(res, 502, "Upstream error");
}

async function streamRom(res, object) {
  setAssetHeaders(res, object, true);
  res.status(200);

  try {
    await pipeline(object.body, res);
  } catch (error) {
    // The visitor left, or storage failed mid-transfer. pipeline() has already closed both
    // sides, and the headers are gone, so there is no error response to send.
    if (error?.code !== "ERR_STREAM_PREMATURE_CLOSE") {
      console.error("GCS ROM stream error", { message: error?.message });
    }
  }
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    sendText(res, 405, "Method not allowed");
    return;
  }

  const { status, message, isRom, objectKey } = resolveObjectKey(req.query.key);
  if (status) {
    sendText(res, status, message);
    return;
  }

  try {
    // EmulatorJS sends a HEAD request before downloading a ROM, to check its browser cache.
    // Answer it from metadata only, so the object is not downloaded twice.
    if (req.method === "HEAD") {
      setAssetHeaders(res, await getGcsObjectMetadata(objectKey), isRom);
      res.status(200).end();
      return;
    }

    if (isRom) {
      // Stream ROMs from our own origin. Redirecting to a signed GCS URL would make the
      // download cross-origin, which fails without a CORS policy on the bucket.
      await streamRom(res, await getGcsObject(objectKey));
      return;
    }

    const image = await getGcsImage(objectKey);
    setAssetHeaders(res, image, false);
    res.status(200).end(image.body);
  } catch (error) {
    sendError(res, error);
  }
}
