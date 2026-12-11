import NextAuth, { CredentialsSignin } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import { prisma } from "@/lib/prisma";
import { compare } from "bcryptjs";
import { isAdminEmail } from "@/features/admin/auth";
import {
  checkRateLimit,
  getClientIp,
  peekRateLimit,
  recordRateLimitHit,
  resetRateLimit,
} from "@/lib/ratelimit";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
// Every attempt from one IP counts, successful or not.
const MAX_LOGIN_ATTEMPTS_PER_IP = 10;
// Only failed attempts count against an account, so a correct login is never blocked by an
// attacker who is merely guessing slowly, and a success clears the counter.
const MAX_FAILED_LOGINS_PER_EMAIL = 10;

// A bcrypt hash of a random value nobody knows. Comparing against it when the account does
// not exist makes unknown emails take as long as wrong passwords, so response times do not
// reveal which admin emails exist.
const DUMMY_PASSWORD_HASH = "$2a$12$wAhCdgzcm5nkLP4JUs0JA.7Dvj52XHCEJ35.6PDCWk.1yFNKEU5uu";

class LoginRateLimited extends CredentialsSignin {
  code = "rate_limited";
}

function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

async function verifyAdminCredentials(email, password) {
  const user = await prisma.user.findUnique({
    where: {
      email: email
    }
  });

  const isPasswordValid = await compare(password, user?.password || DUMMY_PASSWORD_HASH);

  if (!user || !isPasswordValid || (!isAdminEmail(email) && user.role !== "admin")) {
    return null;
  }

  return user;
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  // Self-hosted deployments (Docker / reverse proxies) must explicitly trust the host.
  // This prevents UntrustedHost errors when hitting /api/auth/session.
  trustHost: true,
  secret: process.env.AUTH_SECRET,
  providers: [
    Credentials({
      credentials: {
        email: {},
        password: {},
      },
      // Rate limiting lives here rather than in the login page, because this also runs for
      // direct POSTs to /api/auth/callback/credentials, which bypass the page entirely.
      authorize: async (credentials, request) => {
        const email = normalizeEmail(credentials?.email);
        const password = typeof credentials?.password === "string" ? credentials.password : "";

        if (!email || !password) {
          return null;
        }

        const clientIp = request?.headers ? getClientIp(request) : "unknown";
        const ipLimit = await checkRateLimit(`login:ip:${clientIp}`, MAX_LOGIN_ATTEMPTS_PER_IP, LOGIN_WINDOW_MS);
        const emailKey = `login:email:${email}`;
        const emailLimit = await peekRateLimit(emailKey, MAX_FAILED_LOGINS_PER_EMAIL);

        if (!ipLimit.success || !emailLimit.success) {
          throw new LoginRateLimited();
        }

        const user = await verifyAdminCredentials(email, password);

        if (!user) {
          await recordRateLimitHit(emailKey, MAX_FAILED_LOGINS_PER_EMAIL, LOGIN_WINDOW_MS);
          return null;
        }

        await resetRateLimit(emailKey);

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role
        }
      },
    }),
  ],
  callbacks: {
    jwt: async ({ token, user }) => {
      if (user) {
        token.id = user.id;
        token.role = user.role ?? null;
      }
      return token;
    },
    session: async ({ session, token }) => {
      if (session?.user) {
        session.user.id = token.id;
        session.user.role = token.role;
      }
      return session;
    },
    authorized: async ({ auth }) => {
      // Logged in users are authenticated, otherwise redirect to login page
      return !!auth
    },
  },
})
