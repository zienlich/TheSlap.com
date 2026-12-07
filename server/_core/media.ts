import { randomBytes } from "node:crypto";
import express, { type Express, type Request, type Response } from "express";
import { eq } from "drizzle-orm";
import { mediaUploads, users } from "../../drizzle/schema";
import { getDb } from "../db";
import { authenticateSession } from "./context";
import { hashToken } from "./auth";
import { scanMedia } from "./nsfw";

const allowed = new Map<string, { type: "image" | "video" | "audio"; ext: string }>([
  ["image/jpeg", { type: "image", ext: "jpg" }], ["image/png", { type: "image", ext: "png" }],
  ["image/webp", { type: "image", ext: "webp" }], ["image/gif", { type: "image", ext: "gif" }],
  ["video/mp4", { type: "video", ext: "mp4" }], ["video/webm", { type: "video", ext: "webm" }],
  ["audio/webm", { type: "audio", ext: "webm" }], ["audio/ogg", { type: "audio", ext: "ogg" }], ["audio/mp4", { type: "audio", ext: "m4a" }],
]);

function matchesSignature(mime: string, bytes: Buffer) {
  if (mime === "image/jpeg") return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/png") return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === "image/webp") return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  if (mime === "image/gif") return bytes.toString("ascii", 0, 3) === "GIF";
  if (mime === "video/mp4") return bytes.length >= 12 && bytes.toString("ascii", 4, 8) === "ftyp";
  if (mime === "video/webm" || mime === "audio/webm") return bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  if (mime === "audio/ogg") return bytes.toString("ascii", 0, 4) === "OggS";
  if (mime === "audio/mp4") return bytes.length >= 12 && bytes.toString("ascii", 4, 8) === "ftyp";
  return false;
}

function sendError(res: Response, status: number, message: string) {
  res.status(status).json({ error: message });
}

export function registerMediaRoutes(app: Express) {
  app.post("/api/media/upload", express.raw({ type: "application/octet-stream", limit: "12mb" }), async (req: Request, res: Response) => {
    try {
      const ctx = await authenticateSession(req);
      if (!ctx.user) return sendError(res, 401, "Entre na sua conta para enviar arquivos.");
      const csrf = req.get("x-csrf-token") ?? "";
      if (!ctx.csrfHash || !csrf || hashToken(csrf) !== ctx.csrfHash) return sendError(res, 403, "Validação de segurança falhou. Atualize a página.");
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) return sendError(res, 400, "Arquivo vazio ou inválido.");
      const purpose = req.get("x-media-purpose");
      if (purpose !== "avatar" && purpose !== "post" && purpose !== "message") return sendError(res, 400, "Finalidade do arquivo inválida.");
      const mimeType = (req.get("x-media-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
      const descriptor = allowed.get(mimeType);
      if (!descriptor || ((purpose === "avatar" && descriptor.type !== "image") || (purpose === "post" && descriptor.type === "audio") || (purpose === "message" && !["image", "video", "audio"].includes(descriptor.type)))) return sendError(res, 415, "Formato não permitido. Use JPG, PNG, WebP, GIF, MP4, WebM ou áudio OGG/M4A/WebM.");
      const maxBytes = purpose === "avatar" ? 5 * 1024 * 1024 : descriptor.type === "image" ? 8 * 1024 * 1024 : 12 * 1024 * 1024;
      if (req.body.length > maxBytes) return sendError(res, 413, `Esse arquivo ultrapassa o limite de ${Math.floor(maxBytes / 1024 / 1024)} MB.`);
      if (!matchesSignature(mimeType, req.body)) return sendError(res, 415, "O conteúdo do arquivo não corresponde ao formato informado.");
      if (descriptor.type === "image" || descriptor.type === "video") {
        let moderation;
        try {
          moderation = await scanMedia(mimeType, req.body);
        } catch (error) {
          console.error("[Media] NSFW moderation could not safely inspect the upload", error instanceof Error ? error.message : "unknown error");
          return sendError(res, 503, "Não foi possível verificar esse arquivo com segurança. Tente novamente mais tarde.");
        }
        if (!moderation.allowed) return sendError(res, 422, "Esse arquivo não pode ser enviado.");
      }
      const apiUrl = process.env.MANUS_API_URL;
      const apiKey = process.env.MANUS_API_KEY;
      if (!apiUrl || !apiKey) return sendError(res, 503, "O serviço de armazenamento não está configurado neste ambiente.");
      const objectKey = `users/${ctx.user.id}/${purpose}/${Date.now()}-${randomBytes(12).toString("hex")}.${descriptor.ext}`;
      const presignUrl = new URL("/v1/storage/presign/put", apiUrl);
      presignUrl.searchParams.set("path", objectKey);
      const signed = await fetch(presignUrl, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(15_000) });
      const payload = await signed.json().catch(() => ({})) as { url?: string; error?: string };
      if (!signed.ok || !payload.url) {
        console.error("[Media] Presign request failed", signed.status);
        return sendError(res, 502, "Não foi possível preparar o armazenamento do arquivo.");
      }
      let target: URL;
      try { target = new URL(payload.url); } catch { return sendError(res, 502, "O armazenamento retornou um endereço inválido."); }
      if (target.protocol !== "https:") return sendError(res, 502, "O armazenamento retornou um endereço inseguro.");
      const stored = await fetch(target, { method: "PUT", headers: { "Content-Type": mimeType }, body: new Uint8Array(req.body), signal: AbortSignal.timeout(120_000) });
      if (!stored.ok) {
        console.error("[Media] Object upload failed", stored.status);
        return sendError(res, 502, "O arquivo não foi aceito pelo armazenamento. Tente novamente.");
      }
      const db = await getDb();
      if (!db) return sendError(res, 503, "O banco de dados está indisponível.");
      await db.insert(mediaUploads).values({ ownerId: ctx.user.id, objectKey, purpose, mediaType: descriptor.type, mimeType, byteSize: req.body.length, attachedAt: purpose === "avatar" ? new Date() : null });
      const url = `/manus-storage/${objectKey}`;
      if (purpose === "avatar") await db.update(users).set({ avatarUrl: url }).where(eq(users.id, ctx.user.id));
      return res.status(201).json({ objectKey, purpose, mediaType: descriptor.type, mimeType, byteSize: req.body.length, url });
    } catch (error) {
      if (error instanceof Error && "type" in error && error.type === "entity.too.large") return sendError(res, 413, "Esse arquivo ultrapassa o limite permitido.");
      console.error("[Media] Upload failed", error instanceof Error ? error.message : "unknown error");
      return sendError(res, 500, "O envio falhou. Tente novamente.");
    }
  });
}
