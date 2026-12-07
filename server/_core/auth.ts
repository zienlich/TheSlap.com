import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { COOKIE_NAME } from "@shared/const";
import { sessions } from "../../drizzle/schema";
import { getDb } from "../db";
import { getSessionCookieOptions } from "./cookies";

const scrypt = promisify(scryptCallback);
export const SESSION_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 30;
const CSRF_COOKIE = "theslap_csrf";

export function hashToken(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [salt, keyHex] = stored.split(":");
  if (!salt || !keyHex || !/^[a-f0-9]{128}$/i.test(keyHex)) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = (await scrypt(password, salt, expected.length)) as Buffer;
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function setCsrfCookie(res: Response, req: Request, token: string) {
  res.cookie(CSRF_COOKIE, token, { ...getSessionCookieOptions(req), httpOnly: false, maxAge: SESSION_MAX_AGE_MS });
}

export function clearAuthCookies(res: Response, req: Request) {
  const options = getSessionCookieOptions(req);
  res.clearCookie(COOKIE_NAME, { ...options, maxAge: 0 });
  res.clearCookie(CSRF_COOKIE, { ...options, httpOnly: false, maxAge: 0 });
}

export async function issueSession(userId: number, req: Request, res: Response) {
  const db = await getDb();
  if (!db) throw new Error("Banco indisponível");
  const sessionToken = randomBytes(32).toString("base64url");
  const csrfToken = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_MS);
  await db.insert(sessions).values({ userId, tokenHash: hashToken(sessionToken), csrfHash: hashToken(csrfToken), expiresAt });
  res.cookie(COOKIE_NAME, sessionToken, { ...getSessionCookieOptions(req), maxAge: SESSION_MAX_AGE_MS });
  setCsrfCookie(res, req, csrfToken);
}

export async function revokeSession(token: string | undefined) {
  if (!token) return;
  const db = await getDb();
  if (!db) return;
  await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.tokenHash, hashToken(token)));
}

export function readCsrfCookie(req: Request) {
  const raw = req.headers.cookie ?? "";
  for (const pair of raw.split(";")) {
    const [name, ...rest] = pair.trim().split("=");
    if (name === CSRF_COOKIE) {
      try { return decodeURIComponent(rest.join("=")); } catch { return ""; }
    }
  }
  return "";
}
