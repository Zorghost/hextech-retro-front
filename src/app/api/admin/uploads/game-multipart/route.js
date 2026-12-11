import {
  abortGcsResumableUpload,
  createGcsResumableUpload,
  getGcsBucket,
  getGcsObjectMetadata,
  uploadGcsChunk,
} from "@/lib/gcsStorage";
import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import path from "path";
import { auth } from "@/app/auth";
import { isAdminSession } from "@/features/admin/auth";
import { checkRateLimit, getClientIp, getRateLimitHeaders } from "@/lib/ratelimit";

export const runtime = "nodejs";

const MAX_ROM_BYTES = Number.parseInt(process.env.NEXT_MAX_ROM_BYTES || "", 10) > 0
  ? Number.parseInt(process.env.NEXT_MAX_ROM_BYTES, 10)
  : 256 * 1024 * 1024;
// Long enough for a maximum-size ROM on a slow connection.
const UPLOAD_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const UPLOAD_TOKEN_CONTEXT = "game-multipart-upload:v1";

const ALLOWED_ROM_EXTENSIONS = new Set([
  ".zip",
  ".7z",
  ".nes",
  ".sfc",
  ".smc",
  ".gba",
  ".gb",
  ".gbc",
  ".nds",
  ".gen",
  ".md",
  ".sms",
  ".gg",
  ".pce",
  ".sgx",
  ".n64",
  ".z64",
  ".v64",
  ".bin",
  ".cue",
  ".iso",
  ".cso",
  ".pbp",
  ".chd",
]);

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function getLowerExtension(filename) {
  return path.extname(String(filename || "")).toLowerCase();
}

function assertSafeFilename(filename) {
  if (!isNonEmptyString(filename)) {
    throw new Error("Invalid filename.");
  }

  if (filename.includes("/") || filename.includes("\\") || filename.includes("..") || filename.includes("\u0000")) {
    throw new Error("Invalid filename.");
  }
}

function validateRomFilename(filename) {
  assertSafeFilename(filename);
  const ext = getLowerExtension(filename);

  if (!ext || ext === ".") {
    throw new Error("File extension is required.");
  }

  if (!ALLOWED_ROM_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file extension: ${ext}`);
  }

  return ext;
}

function ensureRomKey(key) {
  if (!isNonEmptyString(key)) throw new Error("Invalid key.");
  if (!key.startsWith("rom/")) throw new Error("Invalid key.");

  const filename = key.slice(4);
  validateRomFilename(filename);
  return filename;
}

function getUploadOwnerId(session) {
  return String(session?.user?.id || session?.user?.email || "");
}

// Upload sessions are carried in a signed token instead of server memory, so that every
// Cloud Run instance can validate them and they survive instance restarts. The token is
// signed, not encrypted: it holds the GCS session ID, which the client already had before.
function getUploadTokenSecret() {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!isNonEmptyString(secret)) {
    throw new Error("AUTH_SECRET must be set to sign upload sessions.");
  }
  return secret;
}

function signUploadTokenPayload(encodedPayload) {
  return createHmac("sha256", getUploadTokenSecret())
    .update(`${UPLOAD_TOKEN_CONTEXT}.${encodedPayload}`)
    .digest("base64url");
}

function createUploadToken({ gcsUploadId, ownerId, key, totalSize }) {
  const encodedPayload = Buffer.from(
    JSON.stringify({
      g: gcsUploadId,
      o: ownerId,
      k: key,
      s: totalSize,
      e: Date.now() + UPLOAD_SESSION_TTL_MS,
    }),
    "utf8",
  ).toString("base64url");

  return `${encodedPayload}.${signUploadTokenPayload(encodedPayload)}`;
}

function readUploadToken(token) {
  const [encodedPayload, signature, ...rest] = String(token || "").split(".");
  if (!encodedPayload || !signature || rest.length > 0) return null;

  const expected = Buffer.from(signUploadTokenPayload(encodedPayload), "utf8");
  const received = Buffer.from(signature, "utf8");
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    if (
      !isNonEmptyString(payload?.g) ||
      !isNonEmptyString(payload?.o) ||
      !isNonEmptyString(payload?.k) ||
      !Number.isInteger(payload?.s) ||
      !Number.isFinite(payload?.e)
    ) {
      return null;
    }

    return {
      gcsUploadId: payload.g,
      ownerId: payload.o,
      key: payload.k,
      totalSize: payload.s,
      expiresAt: payload.e,
    };
  } catch {
    return null;
  }
}

function validateUploadSession({ uploadId, key, ownerId, totalSize }) {
  const uploadSession = readUploadToken(uploadId);

  if (!uploadSession || uploadSession.expiresAt <= Date.now()) {
    return { status: 400, message: "Upload session is invalid or expired." };
  }

  if (uploadSession.ownerId !== ownerId || uploadSession.key !== key) {
    return { status: 403, message: "Upload session does not belong to this administrator." };
  }

  if (totalSize !== undefined && uploadSession.totalSize !== totalSize) {
    return { status: 400, message: "Upload size does not match the initialized session." };
  }

  return { session: uploadSession };
}

export async function POST(request) {
  const session = await auth();

  if (!isAdminSession(session)) {
    return Response.json({ status: "error", message: "Unauthorized" }, { status: 401 });
  }

  const ownerId = getUploadOwnerId(session);

  if (!ownerId) {
    return Response.json({ status: "error", message: "Unauthorized" }, { status: 401 });
  }

  try {
    getGcsBucket();

    const contentType = request.headers.get("content-type") || "";
    const isMultipart = contentType.includes("multipart/form-data");

    if (isMultipart) {
      const formData = await request.formData();
      const action = formData.get("action");

      if (action !== "uploadPart") {
        return Response.json({ status: "error", message: "Invalid multipart action." }, { status: 400 });
      }

      const key = String(formData.get("key") || "");
      const uploadId = String(formData.get("uploadId") || "");
      const partNumber = Number.parseInt(String(formData.get("partNumber") || ""), 10);
      const start = Number.parseInt(String(formData.get("start") || ""), 10);
      const end = Number.parseInt(String(formData.get("end") || ""), 10);
      const totalSize = Number.parseInt(String(formData.get("totalSize") || ""), 10);
      const chunk = formData.get("chunk");

      ensureRomKey(key);

      if (!isNonEmptyString(uploadId)) {
        return Response.json({ status: "error", message: "Upload ID is required." }, { status: 400 });
      }

      const sessionValidation = validateUploadSession({
        uploadId,
        key,
        ownerId,
        totalSize,
      });

      if (!sessionValidation.session) {
        return Response.json(
          { status: "error", message: sessionValidation.message },
          { status: sessionValidation.status },
        );
      }

      if (!Number.isInteger(partNumber) || partNumber < 1) {
        return Response.json({ status: "error", message: "Invalid part number." }, { status: 400 });
      }

      if (!Number.isInteger(start) || !Number.isInteger(end) || !Number.isInteger(totalSize) || start < 0 || end < start || end >= totalSize) {
        return Response.json({ status: "error", message: "Invalid upload range." }, { status: 400 });
      }

      if (!(chunk instanceof File) || chunk.size <= 0) {
        return Response.json({ status: "error", message: "Chunk is required." }, { status: 400 });
      }

      const buffer = Buffer.from(await chunk.arrayBuffer());

      if (buffer.length !== end - start + 1) {
        return Response.json({ status: "error", message: "Upload range does not match chunk size." }, { status: 400 });
      }

      const uploadStatus = await uploadGcsChunk(
        sessionValidation.session.gcsUploadId,
        buffer,
        start,
        end,
        totalSize,
      );

      return Response.json({
        status: "success",
        eTag: `gcs-${partNumber}-${uploadStatus}`,
      });
    }

    const body = await request.json();
    const action = body?.action;

    if (action === "init") {
      // Limit new uploads, not individual chunks within an authenticated upload.
      const clientIp = getClientIp(request);
      const rateLimitKey = `admin:uploads:${session.user.id || clientIp}`;
      const rateLimitResult = await checkRateLimit(rateLimitKey, 3, 60000);

      if (!rateLimitResult.success) {
        return Response.json(
          { status: "error", message: "Too many uploads. Please try again later." },
          {
            status: 429,
            headers: getRateLimitHeaders(rateLimitResult, 3, true),
          }
        );
      }

      const originalName = String(body?.filename || "");
      const totalSize = Number(body?.totalSize);

      if (!Number.isInteger(totalSize) || totalSize <= 0 || totalSize > MAX_ROM_BYTES) {
        return Response.json(
          { status: "error", message: `ROM file must be between 1 byte and ${MAX_ROM_BYTES} bytes.` },
          { status: 400 },
        );
      }

      const ext = validateRomFilename(originalName);
      const filename = `${randomUUID()}${ext}`;
      const key = `rom/${filename}`;

      const gcsUploadId = await createGcsResumableUpload(
        key,
        isNonEmptyString(body?.contentType) ? String(body.contentType) : undefined,
      );

      const uploadId = createUploadToken({ gcsUploadId, ownerId, key, totalSize });

      return Response.json({
        status: "success",
        key,
        uploadId,
      });
    }

    if (action === "complete") {
      const key = String(body?.key || "");
      const uploadId = String(body?.uploadId || "");

      ensureRomKey(key);

      if (!isNonEmptyString(uploadId)) {
        return Response.json({ status: "error", message: "Upload ID is required." }, { status: 400 });
      }

      const sessionValidation = validateUploadSession({ uploadId, key, ownerId });

      if (!sessionValidation.session) {
        return Response.json(
          { status: "error", message: sessionValidation.message },
          { status: sessionValidation.status },
        );
      }

      const filename = ensureRomKey(key);

      // Make sure GCS finalized the object at the expected size before the game is saved,
      // so the database never points at a missing or truncated ROM.
      let uploadedSize = null;
      try {
        const metadata = await getGcsObjectMetadata(key);
        uploadedSize = Number(metadata.contentLength);
      } catch (error) {
        if (error?.code !== 404 && error?.name !== "NotFound") throw error;
      }

      if (uploadedSize !== sessionValidation.session.totalSize) {
        return Response.json(
          { status: "error", message: "Upload is incomplete. Please try again." },
          { status: 400 },
        );
      }

      return Response.json({
        status: "success",
        key,
        filename,
      });
    }

    if (action === "abort") {
      const key = String(body?.key || "");
      const uploadId = String(body?.uploadId || "");

      ensureRomKey(key);

      if (!isNonEmptyString(uploadId)) {
        return Response.json({ status: "error", message: "Upload ID is required." }, { status: 400 });
      }

      const sessionValidation = validateUploadSession({ uploadId, key, ownerId });

      if (!sessionValidation.session) {
        return Response.json(
          { status: "error", message: sessionValidation.message },
          { status: sessionValidation.status },
        );
      }

      await abortGcsResumableUpload(sessionValidation.session.gcsUploadId);

      return Response.json({ status: "success" });
    }

    return Response.json({ status: "error", message: "Unknown action." }, { status: 400 });
  } catch (error) {
    return Response.json(
      {
        status: "error",
        message: typeof error?.message === "string" ? error.message : "Multipart upload failed.",
      },
      { status: 500 },
    );
  }
}
