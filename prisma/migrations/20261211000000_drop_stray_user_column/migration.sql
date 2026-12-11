-- The 20260829_add_password_reset migration added a "passwordResetTokens" column to "User"
-- by mistake: in schema.prisma that name is a relation field, not a column. Nothing reads or
-- writes it, so it is dropped to bring the database back in line with the schema.
ALTER TABLE "User" DROP COLUMN IF EXISTS "passwordResetTokens";

-- Password reset tokens are now stored as SHA-256 hashes. Rows created before this change
-- hold plaintext tokens that can no longer be matched, so they are removed (they expire
-- within an hour anyway; affected users simply request a new link).
DELETE FROM "PasswordResetToken";
