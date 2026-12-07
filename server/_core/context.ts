import type { Request } from "express";
import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { and, eq, gt, isNull } from "drizzle-orm";
import { parse } from "cookie";
import { COOKIE_NAME } from "@shared/const";
import { sessions, users, type User } from "../../drizzle/schema";
import { getDb } from "../db";
import { hashToken } from "./auth";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
  sessionToken: string | null;
  csrfHash: string | null;
};

export async function authenticateSession(req: Request) {
  const sessionToken = parse(req.headers.cookie ?? "")[COOKIE_NAME] ?? null;
  let user: User | null = null;
  let csrfHash: string | null = null;
  if (sessionToken) {
    try {
      const db = await getDb();
      if (db) {
        const found = await db.select({ user: users, csrfHash: sessions.csrfHash })
          .from(sessions)
          .innerJoin(users, eq(sessions.userId, users.id))
          .where(and(
            eq(sessions.tokenHash, hashToken(sessionToken)),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, new Date()),
            eq(users.status, "active"),
          )).limit(1);
        if (found[0]) { user = found[0].user; csrfHash = found[0].csrfHash; }
      }
    } catch (error) {
      console.error("[Auth] Session lookup failed", error instanceof Error ? error.message : "unknown error");
    }
  }
  return { user, sessionToken, csrfHash };
}

export async function createContext(opts: CreateExpressContextOptions): Promise<TrpcContext> {
  return { req: opts.req, res: opts.res, ...await authenticateSession(opts.req) };
}
