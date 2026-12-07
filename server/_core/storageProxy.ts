import type { Express } from "express";
import { and, eq, or } from "drizzle-orm";
import { directMessages } from "../../drizzle/schema";
import { getDb } from "../db";
import { authenticateSession } from "./context";
import { ENV } from "./env";

export function registerStorageProxy(app: Express) {
  app.get("/manus-storage/*", async (req, res) => {
    const key = (req.params as Record<string, string>)[0];
    if (!key) return res.status(400).send("Missing storage key");
    if (key.includes("/message/")) {
      const ctx = await authenticateSession(req);
      if (!ctx.user) return res.status(401).send("Authentication required");
      const db = await getDb();
      const mediaUrl = `/manus-storage/${key}`;
      const [allowed] = db ? await db.select({ id: directMessages.id }).from(directMessages).where(and(eq(directMessages.mediaUrl, mediaUrl), or(eq(directMessages.senderId, ctx.user.id), eq(directMessages.recipientId, ctx.user.id)))).limit(1) : [];
      if (!allowed) return res.status(404).send("Media not found");
    }
    if (!ENV.forgeApiUrl || !ENV.forgeApiKey) return res.status(500).send("Storage proxy not configured");
    try {
      const forgeUrl = new URL("v1/storage/presign/get", ENV.forgeApiUrl.replace(/\/+$/, "") + "/");
      forgeUrl.searchParams.set("path", key);
      const forgeResp = await fetch(forgeUrl, { headers: { Authorization: `Bearer ${ENV.forgeApiKey}` } });
      if (!forgeResp.ok) return res.status(502).send("Storage backend error");
      const { url } = (await forgeResp.json()) as { url: string };
      if (!url) return res.status(502).send("Empty signed URL from backend");
      res.set("Cache-Control", "private, no-store");
      return res.redirect(307, url);
    } catch (err) {
      console.error("[StorageProxy] failed:", err);
      return res.status(502).send("Storage proxy error");
    }
  });
}
