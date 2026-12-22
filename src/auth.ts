import "server-only";

import { randomBytes, createHash } from "node:crypto";
import { isIP } from "node:net";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { getEnvironment } from "@/lib/env";
import { prisma } from "@/lib/db/prisma";
import { verifyPassword } from "@/lib/auth/password";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { writeAuditLog } from "@/modules/audit/service";

const SESSION_TTL_SECONDS = 8 * 60 * 60;
const SESSION_IDLE_TTL_MILLISECONDS = 30 * 60 * 1000;
const SESSION_TOUCH_INTERVAL_MILLISECONDS = 5 * 60 * 1000;

const credentialsSchema = z
  .object({
    email: z.email().max(254),
    password: z.string().min(1).max(128),
  })
  .strict();

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function requestIp(headers: Headers): string {
  const forwardedFor = headers.get("x-forwarded-for");
  const forwardedIp = forwardedFor?.split(",").at(-1)?.trim();
  const realIp = headers.get("x-real-ip")?.trim();
  if (forwardedIp && isIP(forwardedIp)) {
    return forwardedIp;
  }
  if (realIp && isIP(realIp)) {
    return realIp;
  }
  return "unknown";
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: getEnvironment().AUTH_SECRET,
  trustHost: true,
  session: {
    strategy: "jwt",
    maxAge: SESSION_TTL_SECONDS,
  },
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(rawCredentials, request) {
        const parsed = credentialsSchema.safeParse({
          email: rawCredentials?.email,
          password: rawCredentials?.password,
        });
        if (!parsed.success) {
          return null;
        }

        const email = parsed.data.email.trim().toLowerCase();
        const [ipLimit, accountLimit] = await Promise.all([
          checkRateLimit(`auth-login-ip:${requestIp(request.headers)}`, {
            limit: 20,
            windowSeconds: 15 * 60,
          }),
          checkRateLimit(`auth-login-account:${email}`, {
            limit: 10,
            windowSeconds: 15 * 60,
          }),
        ]);
        if (!ipLimit.allowed || !accountLimit.allowed) {
          return null;
        }

        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id: true,
            passwordHash: true,
            isActive: true,
            deletedAt: true,
            failedLoginCount: true,
            lockedUntil: true,
            passwordChangedAt: true,
          },
        });
        const passwordValid = await verifyPassword(
          parsed.data.password,
          user?.passwordHash ?? null,
        );
        const now = new Date();
        const isLocked = Boolean(user?.lockedUntil && user.lockedUntil > now);
        const eligible =
          user?.isActive === true && user.deletedAt === null && !isLocked;

        if (!user || !eligible || !passwordValid) {
          if (user?.isActive && !user.deletedAt && !isLocked && !passwordValid) {
            const nextFailureCount = user.failedLoginCount + 1;
            const lockSeconds =
              nextFailureCount >= 5
                ? Math.min(30 * 60, 60 * 2 ** (nextFailureCount - 5))
                : 0;
            const lockedUntil = lockSeconds
              ? new Date(now.getTime() + lockSeconds * 1000)
              : null;

            await prisma.$transaction(async (transaction) => {
              const updated = await transaction.user.updateMany({
                where: {
                  id: user.id,
                  failedLoginCount: user.failedLoginCount,
                  isActive: true,
                },
                data: {
                  failedLoginCount: { increment: 1 },
                  lockedUntil,
                },
              });
              if (updated.count === 1) {
                await writeAuditLog(
                  {
                    action: "auth.login.failed",
                    entityType: "User",
                    entityId: user.id,
                    metadata: { reason: "invalid_credentials" },
                  },
                  transaction,
                );
              }
            });
          }
          return null;
        }

        const signedIn = await prisma.$transaction(async (transaction) => {
          const updated = await transaction.user.updateMany({
            where: { id: user.id, isActive: true, deletedAt: null },
            data: {
              failedLoginCount: 0,
              lockedUntil: null,
              lastLoginAt: now,
            },
          });
          if (updated.count !== 1) {
            return false;
          }
          await writeAuditLog(
            {
              action: "auth.login.succeeded",
              entityType: "User",
              entityId: user.id,
              metadata: { method: "credentials" },
            },
            transaction,
          );
          return true;
        });

        return signedIn ? { id: user.id } : null;
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) {
        const sessionToken = randomBytes(32).toString("base64url");
        await prisma.authSession.create({
          data: {
            sessionTokenHash: hashSessionToken(sessionToken),
            userId: user.id,
            expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
          },
        });
        return { sid: sessionToken };
      }
      return token;
    },
    async session({ session, token }) {
      if (typeof token.sid !== "string") {
        return {
          ...session,
          user: { id: "", name: null, email: null, image: null },
        };
      }

      const savedSession = await prisma.authSession.findUnique({
        where: { sessionTokenHash: hashSessionToken(token.sid) },
        select: {
          userId: true,
          createdAt: true,
          expiresAt: true,
          lastSeenAt: true,
          user: {
            select: {
              isActive: true,
              deletedAt: true,
              passwordChangedAt: true,
            },
          },
        },
      });
      const now = new Date();
      if (
        !savedSession ||
        savedSession.expiresAt <= now ||
        now.getTime() - savedSession.lastSeenAt.getTime() >
          SESSION_IDLE_TTL_MILLISECONDS ||
        !savedSession.user.isActive ||
        savedSession.user.deletedAt ||
        (savedSession.user.passwordChangedAt &&
          savedSession.user.passwordChangedAt > savedSession.createdAt)
      ) {
        return {
          ...session,
          user: { id: "", name: null, email: null, image: null },
        };
      }

      if (
        now.getTime() - savedSession.lastSeenAt.getTime() >=
        SESSION_TOUCH_INTERVAL_MILLISECONDS
      ) {
        await prisma.authSession.updateMany({
          where: {
            sessionTokenHash: hashSessionToken(token.sid),
            lastSeenAt: savedSession.lastSeenAt,
          },
          data: { lastSeenAt: now },
        });
      }

      return {
        ...session,
        user: {
          id: savedSession.userId,
          name: null,
          email: null,
          image: null,
        },
      };
    },
  },
  events: {
    async signOut(message) {
      const sessionToken = "token" in message ? message.token?.sid : undefined;
      if (typeof sessionToken === "string") {
        const sessionTokenHash = hashSessionToken(sessionToken);
        const savedSession = await prisma.authSession.findUnique({
          where: { sessionTokenHash },
          select: { userId: true },
        });
        if (savedSession) {
          await prisma.$transaction(async (transaction) => {
            await transaction.authSession.deleteMany({
              where: { sessionTokenHash },
            });
            await writeAuditLog(
              {
                actorUserId: savedSession.userId,
                action: "auth.logout",
                entityType: "User",
                entityId: savedSession.userId,
                metadata: { method: "credentials" },
              },
              transaction,
            );
          });
        }
      }
    },
  },
});
