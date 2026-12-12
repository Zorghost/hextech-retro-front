"use server";

import { prisma } from "@/lib/prisma";
import { sendPasswordResetEmail } from "@/lib/mail";
import { hash } from "bcryptjs";
import crypto from "crypto";
import { headers } from "next/headers";
import { checkRateLimit, getClientIp } from "@/lib/ratelimit";
import { getSiteUrl } from "@/lib/siteUrl";

// Every export of a "use server" file is a server action that anyone can call with any
// arguments, so each one validates its own input.

const RESET_TOKEN_EXPIRY_HOURS = 1;
const MIN_PASSWORD_LENGTH = 8;
// bcrypt ignores everything after the first 72 bytes of a password.
const MAX_PASSWORD_BYTES = 72;
const MAX_EMAIL_LENGTH = 320;
const GENERIC_REQUEST_MESSAGE = "If an account exists, a reset link has been sent.";
const INVALID_LINK_MESSAGE = "Invalid or expired reset link.";

/**
 * Generate a secure random token for password reset
 */
function generateResetToken() {
  return crypto.randomBytes(32).toString("hex");
}

/**
 * Only a SHA-256 hash of the token is stored, so a leaked database row or backup cannot be
 * used to reset a password. The token has 256 bits of entropy, so a fast hash is enough.
 */
function hashResetToken(token) {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

function isWellFormedToken(token) {
  return typeof token === "string" && /^[a-f0-9]{64}$/.test(token);
}

async function getRequestIp() {
  return getClientIp({ headers: await headers() });
}

/**
 * Request a password reset by email
 */
export async function requestPasswordReset(rawEmail) {
  try {
    const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";

    if (!email || email.length > MAX_EMAIL_LENGTH || !email.includes("@")) {
      return { success: false, code: "invalid", message: "Please enter a valid email address." };
    }

    // Per IP: stops one client from flooding many different addresses with emails.
    const ipLimit = await checkRateLimit(`password-reset:ip:${await getRequestIp()}`, 10, 60 * 60 * 1000);
    // Per email: 3 requests per 30 minutes for any one address.
    const emailLimit = await checkRateLimit(`password-reset:${email}`, 3, 30 * 60 * 1000);

    if (!ipLimit.success || !emailLimit.success) {
      // Same answer as success, so the limit does not reveal whether the account exists.
      return { success: true, code: "sent", message: GENERIC_REQUEST_MESSAGE };
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (!user) {
      // Don't reveal if email exists for security
      return { success: true, code: "sent", message: GENERIC_REQUEST_MESSAGE };
    }

    const token = generateResetToken();
    const expiresAt = new Date(Date.now() + RESET_TOKEN_EXPIRY_HOURS * 60 * 60 * 1000);

    // Replace any older tokens, so only the newest link works.
    await prisma.$transaction([
      prisma.passwordResetToken.deleteMany({ where: { email } }),
      prisma.passwordResetToken.create({
        data: {
          token: hashResetToken(token),
          email,
          expiresAt,
        },
      }),
    ]);

    // The site URL comes from configuration, never from the request's Host header, so a
    // forged Host cannot make the email point at another site.
    const resetUrl = `${getSiteUrl()}/auth/reset-password?token=${token}`;

    await sendPasswordResetEmail(email, resetUrl);

    return { success: true, code: "sent", message: GENERIC_REQUEST_MESSAGE };
  } catch (error) {
    console.error("Password reset request failed:", error);
    return { success: false, code: "error", message: "An error occurred. Please try again later." };
  }
}

/**
 * Reset password with token
 */
export async function resetPassword(token, newPassword) {
  try {
    if (!isWellFormedToken(token) || typeof newPassword !== "string") {
      return { success: false, message: "Invalid request." };
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return { success: false, message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` };
    }

    if (Buffer.byteLength(newPassword, "utf8") > MAX_PASSWORD_BYTES) {
      return { success: false, message: `Password must be at most ${MAX_PASSWORD_BYTES} bytes long.` };
    }

    const ipLimit = await checkRateLimit(`password-reset-submit:ip:${await getRequestIp()}`, 10, 15 * 60 * 1000);
    if (!ipLimit.success) {
      return { success: false, message: "Too many attempts. Please try again later." };
    }

    const tokenHash = hashResetToken(token);
    const resetToken = await prisma.passwordResetToken.findUnique({
      where: { token: tokenHash },
      select: { email: true, expiresAt: true },
    });

    if (!resetToken) {
      return { success: false, message: INVALID_LINK_MESSAGE };
    }

    if (new Date() > resetToken.expiresAt) {
      await prisma.passwordResetToken.deleteMany({ where: { token: tokenHash } });
      return { success: false, message: "Reset link has expired. Please request a new one." };
    }

    // Hash outside the transaction: bcrypt is slow and the transaction should stay short.
    const hashedPassword = await hash(newPassword, 12);

    const consumed = await prisma.$transaction(async (tx) => {
      // Deleting the token is what claims it: if two requests use the same link at once,
      // only one of them deletes the row, and the other changes nothing.
      const { count } = await tx.passwordResetToken.deleteMany({
        where: { token: tokenHash, expiresAt: { gt: new Date() } },
      });

      if (count !== 1) {
        return false;
      }

      await tx.user.update({
        where: { email: resetToken.email },
        data: { password: hashedPassword, updated_at: new Date() },
      });

      // Any other outstanding links for this account stop working too.
      await tx.passwordResetToken.deleteMany({ where: { email: resetToken.email } });

      return true;
    });

    if (!consumed) {
      return { success: false, message: INVALID_LINK_MESSAGE };
    }

    return { success: true, message: "Password reset successfully. You can now log in." };
  } catch (error) {
    console.error("Password reset failed:", error);
    return { success: false, message: "An error occurred. Please try again." };
  }
}

/**
 * Verify reset token exists and is valid
 */
export async function verifyResetToken(token) {
  try {
    if (!isWellFormedToken(token)) {
      return { valid: false };
    }

    const resetToken = await prisma.passwordResetToken.findUnique({
      where: { token: hashResetToken(token) },
      select: { expiresAt: true },
    });

    if (!resetToken) {
      return { valid: false };
    }

    if (new Date() > resetToken.expiresAt) {
      return { valid: false, expired: true };
    }

    // Deliberately does not return the account's email: this is callable by anyone.
    return { valid: true };
  } catch (error) {
    console.error("Token verification failed:", error);
    return { valid: false };
  }
}
