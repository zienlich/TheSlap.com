import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, gt, inArray, isNotNull, isNull, like, ne, notInArray, or } from "drizzle-orm";
import { z } from "zod";
import { botScheduledPosts, creatorApplications, comments, deletedConversations, directMessages, follows, likes, messageGroupMembers, messageGroupMessages, messageGroups, mediaUploads, notifications, passwordResetTokens, postCollaborators, postMedia, posts, sessions, shares, userPresence, users } from "../drizzle/schema";
import { getDb } from "./db";
import { DEMO_BOT_LOGIN_METHOD, seedDemoBots } from "./demo-bots";
import { ENV } from "./_core/env";
import { clearAuthCookies, hashPassword, hashToken, issueSession, revokeSession, verifyPassword } from "./_core/auth";
import { sendPasswordResetCode } from "./_core/password-reset-email";
import { randomBytes, randomInt } from "node:crypto";
import { adminProcedure, protectedProcedure, publicProcedure, recoveryOperatorProcedure, router } from "./_core/trpc";
import { PASSWORD_RECOVERY_OPERATOR_EMAIL } from "@shared/const";

const authAttempts = new Map<string, { start: number; count: number }>();
function limitAuth(ip: string, key: string, max: number) {
  const now = Date.now();
  const id = `${ip}:${key}`;
  const current = authAttempts.get(id);
  if (!current || now - current.start > 15 * 60_000) {
    authAttempts.set(id, { start: now, count: 1 });
    return;
  }
  if (current.count >= max) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Muitas tentativas. Aguarde alguns minutos e tente novamente." });
  current.count++;
}

const publicUser = (user: typeof users.$inferSelect) => ({
  id: user.id,
  name: user.name ?? user.username ?? "Pessoa",
  username: user.username,
  bio: user.loginMethod === DEMO_BOT_LOGIN_METHOD && user.bio?.trim().toLowerCase() === "bot" ? "" : user.bio,
  avatarUrl: user.avatarUrl,
  isVerified: user.isVerified,
  isBot: user.loginMethod === DEMO_BOT_LOGIN_METHOD,
  role: user.role,
  createdAt: user.createdAt,
});

const PROTECTED_DEVELOPER_EMAIL = "zienlichpessoal@gmail.com";
const PROTECTED_SUPPORT_EMAIL = "shadowcorporacao@gmail.com";
function enforceProtectedSupportAccount(actorEmail: string | null | undefined, targetEmail: string | null | undefined) {
  if (targetEmail?.trim().toLowerCase() === PROTECTED_SUPPORT_EMAIL && actorEmail?.trim().toLowerCase() !== PROTECTED_DEVELOPER_EMAIL) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Somente zienlichpessoal@gmail.com pode excluir, verificar ou banir esta conta." });
  }
}

const requireDb = async () => {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
  return db;
};

const ONLINE_WINDOW_MS = 90_000;
async function getOnlineUserIds(db: Awaited<ReturnType<typeof requireDb>>, userIds: number[]) {
  const uniqueIds = Array.from(new Set(userIds));
  if (!uniqueIds.length) return new Set<number>();
  const rows = await db.select({ userId: userPresence.userId }).from(userPresence)
    .where(and(inArray(userPresence.userId, uniqueIds), gt(userPresence.lastSeenAt, new Date(Date.now() - ONLINE_WINDOW_MS))));
  return new Set(rows.map(row => row.userId));
}

async function createNotification(db: Pick<Awaited<ReturnType<typeof requireDb>>, "insert">, input: { recipientId: number; actorId: number; type: "like" | "comment" | "follow" | "share"; postId?: number }) {
  const now = new Date();
  const window = Math.floor(now.getTime() / 300_000);
  const dedupeKey = `${input.recipientId}:${input.actorId}:${input.type}:${input.postId ?? "profile"}:${window}`;
  await db.insert(notifications).values({ ...input, dedupeKey, createdAt: now }).onDuplicateKeyUpdate({ set: { readAt: null, createdAt: now } });
}

export const appRouter = router({
  auth: router({
    me: publicProcedure.query(({ ctx }) => ctx.user ? { ...publicUser(ctx.user), email: ctx.user.email } : null),
    accountInfo: protectedProcedure.query(({ ctx }) => ({ email: ctx.user.email, createdAt: ctx.user.createdAt, lastSignedIn: ctx.user.lastSignedIn, loginMethod: ctx.user.loginMethod, status: ctx.user.status, role: ctx.user.role })),
    signup: publicProcedure.input(z.object({
      email: z.string().trim().email().max(320),
      password: z.string().min(10).max(128),
      username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/),
      name: z.string().trim().min(2).max(60),
    })).mutation(async ({ ctx, input }) => {
      limitAuth(ctx.req.ip ?? "unknown", "signup", 8);
      const db = await requireDb();
      const email = input.email.toLowerCase();
      const exists = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      const handleExists = await db.select({ id: users.id }).from(users).where(eq(users.username, input.username)).limit(1);
      if (exists.length || handleExists.length) throw new TRPCError({ code: "CONFLICT", message: exists.length ? "Este e-mail já tem uma conta." : "Esse nome de usuário já está em uso." });
      try {
        const created = await db.insert(users).values({
          name: input.name,
          email,
          username: input.username,
          passwordHash: await hashPassword(input.password),
          loginMethod: "email_password",
          lastSignedIn: new Date(),
        }).$returningId();
        const id = created[0]?.id;
        if (!id) throw new Error("Não foi possível criar a conta");
        const user = await db.select().from(users).where(eq(users.id, id)).limit(1);
        await issueSession(id, ctx.req, ctx.res);
        return user[0] ? publicUser(user[0]) : null;
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error("[Auth] Signup failed", error instanceof Error ? error.message : "unknown error");
        throw new TRPCError({ code: "CONFLICT", message: "Não foi possível criar a conta com esses dados." });
      }
    }),
    login: publicProcedure.input(z.object({ email: z.string().trim().email().max(320), password: z.string().min(1).max(128) })).mutation(async ({ ctx, input }) => {
      limitAuth(ctx.req.ip ?? "unknown", "login", 12);
      const db = await requireDb();
      const found = await db.select().from(users).where(eq(users.email, input.email.toLowerCase())).limit(1);
      const user = found[0];
      const valid = user?.passwordHash ? await verifyPassword(input.password, user.passwordHash) : false;
      if (!user || !valid || user.status === "suspended") throw new TRPCError({ code: "UNAUTHORIZED", message: "E-mail ou senha incorretos." });
      if (user.status === "deactivated") await db.update(users).set({ status: "active" }).where(eq(users.id, user.id));
      await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, user.id));
      await issueSession(user.id, ctx.req, ctx.res);
      return publicUser(user);
    }),
    logout: publicProcedure.mutation(async ({ ctx }) => {
      await revokeSession(ctx.sessionToken ?? undefined);
      clearAuthCookies(ctx.res, ctx.req);
      return { success: true } as const;
    }),
    changePassword: protectedProcedure.input(z.object({ currentPassword: z.string().min(1).max(128), newPassword: z.string().min(10).max(128) })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      if (!ctx.user.passwordHash || !(await verifyPassword(input.currentPassword, ctx.user.passwordHash))) throw new TRPCError({ code: "UNAUTHORIZED", message: "Senha atual incorreta." });
      if (await verifyPassword(input.newPassword, ctx.user.passwordHash)) throw new TRPCError({ code: "BAD_REQUEST", message: "A nova senha deve ser diferente da atual." });
      await db.update(users).set({ passwordHash: await hashPassword(input.newPassword) }).where(eq(users.id, ctx.user.id));
      return { success: true };
    }),
    deactivateAccount: protectedProcedure.input(z.object({ password: z.string().min(1).max(128) })).mutation(async ({ ctx, input }) => {
      limitAuth(ctx.req.ip ?? "unknown", `deactivate:${ctx.user.id}`, 5);
      const db = await requireDb();
      await db.transaction(async tx => {
        const [account] = await tx.select({ id: users.id, passwordHash: users.passwordHash, status: users.status })
          .from(users).where(eq(users.id, ctx.user.id)).limit(1).for("update");
        if (!account || !account.passwordHash || !(await verifyPassword(input.password, account.passwordHash))) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "Senha incorreta. A conta não foi desativada." });
        }
        if (account.status !== "active") throw new TRPCError({ code: "BAD_REQUEST", message: "Esta conta não está ativa." });
        const now = new Date();
        await tx.update(users).set({ status: "deactivated" }).where(eq(users.id, account.id));
        await tx.update(sessions).set({ revokedAt: now }).where(and(eq(sessions.userId, account.id), isNull(sessions.revokedAt)));
      });
      clearAuthCookies(ctx.res, ctx.req);
      return { success: true as const };
    }),
    deleteAccount: protectedProcedure.input(z.object({ password: z.string().min(1).max(128) })).mutation(async ({ ctx, input }) => {
      limitAuth(ctx.req.ip ?? "unknown", `delete-account:${ctx.user.id}`, 5);
      const db = await requireDb();
      await db.transaction(async tx => {
        const [account] = await tx.select({ id: users.id, passwordHash: users.passwordHash })
          .from(users).where(eq(users.id, ctx.user.id)).limit(1).for("update");
        if (!account || !account.passwordHash || !(await verifyPassword(input.password, account.passwordHash))) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "Senha incorreta. A conta não foi excluída." });
        }

        const authoredPosts = await tx.select({ id: posts.id }).from(posts).where(eq(posts.authorId, account.id));
        const postIds = authoredPosts.map(post => post.id);
        for (let offset = 0; offset < postIds.length; offset += 500) {
          const batch = postIds.slice(offset, offset + 500);
          await tx.delete(botScheduledPosts).where(inArray(botScheduledPosts.postId, batch));
          await tx.delete(postCollaborators).where(inArray(postCollaborators.postId, batch));
          await tx.delete(likes).where(inArray(likes.postId, batch));
          await tx.delete(comments).where(inArray(comments.postId, batch));
          await tx.delete(shares).where(inArray(shares.postId, batch));
          await tx.delete(notifications).where(inArray(notifications.postId, batch));
          await tx.delete(postMedia).where(inArray(postMedia.postId, batch));
          await tx.delete(posts).where(inArray(posts.id, batch));
        }

        const ownedGroups = await tx.select({ id: messageGroups.id }).from(messageGroups).where(eq(messageGroups.createdById, account.id));
        const ownedGroupIds = ownedGroups.map(group => group.id);
        if (ownedGroupIds.length) {
          await tx.delete(messageGroupMessages).where(inArray(messageGroupMessages.groupId, ownedGroupIds));
          await tx.delete(messageGroupMembers).where(inArray(messageGroupMembers.groupId, ownedGroupIds));
          await tx.delete(messageGroups).where(inArray(messageGroups.id, ownedGroupIds));
        }
        await tx.delete(messageGroupMessages).where(eq(messageGroupMessages.senderId, account.id));
        await tx.delete(messageGroupMembers).where(eq(messageGroupMembers.userId, account.id));
        await tx.delete(postCollaborators).where(or(eq(postCollaborators.userId, account.id), eq(postCollaborators.invitedById, account.id)));
        await tx.delete(botScheduledPosts).where(eq(botScheduledPosts.botId, account.id));
        await tx.delete(likes).where(eq(likes.userId, account.id));
        await tx.delete(comments).where(eq(comments.authorId, account.id));
        await tx.delete(shares).where(eq(shares.userId, account.id));
        await tx.delete(notifications).where(or(eq(notifications.actorId, account.id), eq(notifications.recipientId, account.id)));
        await tx.delete(follows).where(or(eq(follows.followerId, account.id), eq(follows.followedId, account.id)));
        await tx.delete(directMessages).where(or(eq(directMessages.senderId, account.id), eq(directMessages.recipientId, account.id)));
        await tx.delete(deletedConversations).where(or(eq(deletedConversations.userId, account.id), eq(deletedConversations.peerId, account.id)));
        await tx.delete(postMedia).where(eq(postMedia.ownerId, account.id));
        await tx.delete(mediaUploads).where(eq(mediaUploads.ownerId, account.id));
        await tx.update(creatorApplications).set({ reviewedBy: null }).where(eq(creatorApplications.reviewedBy, account.id));
        await tx.delete(creatorApplications).where(eq(creatorApplications.userId, account.id));
        await tx.delete(userPresence).where(eq(userPresence.userId, account.id));
        await tx.delete(sessions).where(eq(sessions.userId, account.id));
        await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, account.id));
        await tx.delete(users).where(eq(users.id, account.id));
      });
      clearAuthCookies(ctx.res, ctx.req);
      return { success: true as const };
    }),
    mySessions: protectedProcedure.query(async ({ ctx }) => {
      const db = await requireDb();
      const currentHash = ctx.sessionToken ? hashToken(ctx.sessionToken) : "";
      const rows = await db.select({ id: sessions.id, createdAt: sessions.createdAt, expiresAt: sessions.expiresAt, revokedAt: sessions.revokedAt, tokenHash: sessions.tokenHash }).from(sessions).where(and(eq(sessions.userId, ctx.user.id), isNull(sessions.revokedAt))).orderBy(desc(sessions.createdAt));
      return rows.map(({ tokenHash, ...session }) => ({ ...session, current: tokenHash === currentHash }));
    }),
    revokeOtherSessions: protectedProcedure.mutation(async ({ ctx }) => {
      const db = await requireDb();
      const currentHash = ctx.sessionToken ? hashToken(ctx.sessionToken) : "";
      const active = await db.select({ id: sessions.id, tokenHash: sessions.tokenHash }).from(sessions).where(and(eq(sessions.userId, ctx.user.id), isNull(sessions.revokedAt)));
      const others = active.filter(session => session.tokenHash !== currentHash).map(session => session.id);
      if (others.length) await db.update(sessions).set({ revokedAt: new Date() }).where(inArray(sessions.id, others));
      return { revoked: others.length };
    }),
    requestPasswordReset: publicProcedure.input(z.object({ email: z.string().trim().email().max(320) })).mutation(async ({ ctx, input }) => {
      const normalizedEmail = input.email.toLowerCase();
      limitAuth(ctx.req.ip ?? "unknown", "password-reset-request", 8);
      limitAuth("email", `password-reset:${hashToken(normalizedEmail)}`, 3);
      if (!process.env.GMAIL_APP_PASSWORD) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A recuperação automática ainda aguarda a configuração segura do e-mail de envio." });
      const db = await requireDb();
      const [account] = await db.select({ id: users.id, email: users.email, passwordHash: users.passwordHash, status: users.status })
        .from(users).where(eq(users.email, normalizedEmail)).limit(1);
      if (account && account.status !== "suspended" && account.email) {
        const code = String(randomInt(0, 100_000_000)).padStart(8, "0");
        const tokenHash = hashToken(code);
        await db.transaction(async tx => {
          await tx.delete(passwordResetTokens).where(and(eq(passwordResetTokens.userId, account.id), isNull(passwordResetTokens.consumedAt)));
          await tx.insert(passwordResetTokens).values({ userId: account.id, tokenHash, expiresAt: new Date(Date.now() + 15 * 60_000) });
        });
        try {
          await sendPasswordResetCode(account.email, code);
        } catch (error) {
          await db.delete(passwordResetTokens).where(and(eq(passwordResetTokens.userId, account.id), eq(passwordResetTokens.tokenHash, tokenHash)));
          console.error("[Password reset] Email delivery failed", error instanceof Error ? error.name : "unknown error");
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível enviar o código agora. Tente novamente mais tarde ou fale com o suporte." });
        }
      }
      return { success: true as const, message: "Se o e-mail estiver cadastrado em uma conta recuperável, enviaremos um código válido por 15 minutos." };
    }),
    createMyRecoveryLink: protectedProcedure.mutation(async ({ ctx }) => {
      const normalizedEmail = ctx.user.email?.trim().toLowerCase();
      if (!normalizedEmail) throw new TRPCError({ code: "BAD_REQUEST", message: "Esta conta não possui um e-mail cadastrado para recuperação." });
      limitAuth(ctx.req.ip ?? "unknown", `self-recovery:${ctx.user.id}`, 5);
      const db = await requireDb();
      const token = randomBytes(32).toString("base64url");
      const tokenHash = hashToken(token);
      const expiresAt = new Date(Date.now() + 15 * 60_000);
      await db.transaction(async tx => {
        await tx.delete(passwordResetTokens).where(and(eq(passwordResetTokens.userId, ctx.user.id), isNull(passwordResetTokens.consumedAt)));
        await tx.insert(passwordResetTokens).values({ userId: ctx.user.id, tokenHash, expiresAt });
      });
      return { token, targetEmail: normalizedEmail, expiresAt, expiresInMinutes: 15 };
    }),
    createRecoveryLink: recoveryOperatorProcedure.input(z.object({ email: z.string().trim().email().max(320) })).mutation(async ({ ctx, input }) => {
      const normalizedEmail = input.email.toLowerCase();
      if (normalizedEmail === PASSWORD_RECOVERY_OPERATOR_EMAIL) throw new TRPCError({ code: "BAD_REQUEST", message: "A conta de recuperação não pode gerar um código para si mesma." });
      limitAuth(ctx.req.ip ?? "unknown", `operator-recovery:${ctx.user.id}`, 5);
      limitAuth("target", `operator-recovery:${hashToken(normalizedEmail)}`, 3);
      const db = await requireDb();
      const [target] = await db.select({ id: users.id, email: users.email, status: users.status })
        .from(users).where(eq(users.email, normalizedEmail)).limit(1);
      if (!target?.email || target.status === "suspended") throw new TRPCError({ code: "NOT_FOUND", message: "Conta não encontrada ou suspensa." });
      const token = randomBytes(32).toString("base64url");
      const tokenHash = hashToken(token);
      const expiresAt = new Date(Date.now() + 15 * 60_000);
      await db.transaction(async tx => {
        await tx.delete(passwordResetTokens).where(and(eq(passwordResetTokens.userId, target.id), isNull(passwordResetTokens.consumedAt)));
        await tx.insert(passwordResetTokens).values({ userId: target.id, tokenHash, expiresAt });
      });
      return { token, targetEmail: target.email, expiresAt, expiresInMinutes: 15 };
    }),
    completePasswordReset: publicProcedure.input(z.object({ email: z.string().trim().email().max(320), code: z.string().min(8).max(128).regex(/^[A-Za-z0-9_-]+$/), newPassword: z.string().min(10).max(128) })).mutation(async ({ ctx, input }) => {
      const normalizedEmail = input.email.toLowerCase();
      limitAuth(ctx.req.ip ?? "unknown", `password-reset-complete:${hashToken(normalizedEmail)}`, 8);
      limitAuth("email", `password-reset-verify:${hashToken(normalizedEmail)}`, 10);
      const db = await requireDb();
      const tokenHash = hashToken(input.code);
      await db.transaction(async tx => {
        const [account] = await tx.select({ id: users.id }).from(users).where(eq(users.email, normalizedEmail)).limit(1);
        if (!account) throw new TRPCError({ code: "UNAUTHORIZED", message: "Código inválido ou expirado. Solicite um novo código." });
        const [token] = await tx.select({ id: passwordResetTokens.id, expiresAt: passwordResetTokens.expiresAt, consumedAt: passwordResetTokens.consumedAt })
          .from(passwordResetTokens).where(and(eq(passwordResetTokens.userId, account.id), eq(passwordResetTokens.tokenHash, tokenHash))).limit(1).for("update");
        const now = new Date();
        if (!token || token.consumedAt || token.expiresAt <= now) throw new TRPCError({ code: "UNAUTHORIZED", message: "Código inválido ou expirado. Solicite um novo código." });
        await tx.update(users).set({ passwordHash: await hashPassword(input.newPassword) }).where(eq(users.id, account.id));
        await tx.update(passwordResetTokens).set({ consumedAt: now }).where(eq(passwordResetTokens.id, token.id));
        await tx.update(sessions).set({ revokedAt: now }).where(and(eq(sessions.userId, account.id), isNull(sessions.revokedAt)));
      });
      clearAuthCookies(ctx.res, ctx.req);
      return { success: true as const };
    }),
  }),
  feed: router({
    list: publicProcedure.input(z.object({ section: z.enum(["mural", "videos"]).optional() }).optional()).query(async ({ ctx, input }) => {
      const db = await requireDb();
      const section = input?.section ?? "mural";
      const sectionPosts = section === "videos"
        ? inArray(posts.id, db.select({ postId: postMedia.postId }).from(postMedia).where(eq(postMedia.mediaType, "video")))
        : or(
          inArray(posts.id, db.select({ postId: postMedia.postId }).from(postMedia).where(eq(postMedia.mediaType, "image"))),
          notInArray(posts.id, db.select({ postId: postMedia.postId }).from(postMedia)),
        );
      const rows = await db.select({
        id: posts.id, content: posts.content, createdAt: posts.createdAt, authorId: users.id, likeCountTestValue: posts.likeCountTestValue,
        name: users.name, username: users.username, avatarUrl: users.avatarUrl, isVerified: users.isVerified, authorLoginMethod: users.loginMethod,
      }).from(posts).innerJoin(users, eq(posts.authorId, users.id))
        .where(and(
          eq(posts.status, "visible"),
          eq(users.status, "active"),
          sectionPosts,
        )).orderBy(desc(posts.createdAt)).limit(30);
      return Promise.all(rows.map(async post => {
        const { authorLoginMethod, ...publicPost } = post;
        const [likeCount] = await db.select({ value: count() }).from(likes).where(eq(likes.postId, post.id));
        const [commentCount] = await db.select({ value: count() }).from(comments).where(and(eq(comments.postId, post.id), eq(comments.status, "visible")));
        const liked = ctx.user ? await db.select({ id: likes.id }).from(likes).where(and(eq(likes.postId, post.id), eq(likes.userId, ctx.user.id))).limit(1) : [];
        const media = await db.select({ id: postMedia.id, objectKey: postMedia.objectKey, mediaType: postMedia.mediaType, mimeType: postMedia.mimeType }).from(postMedia).where(eq(postMedia.postId, post.id)).orderBy(postMedia.position);
        return { ...publicPost, isBot: authorLoginMethod === DEMO_BOT_LOGIN_METHOD, name: post.name ?? post.username ?? "Pessoa", likes: post.likeCountTestValue ?? Number(likeCount?.value ?? 0), comments: Number(commentCount?.value ?? 0), liked: liked.length > 0, media: media.map(item => ({ ...item, url: `/manus-storage/${item.objectKey}` })) };
      }));
    }),
    creatorStatuses: publicProcedure.input(z.object({ userIds: z.array(z.number().int().positive()).min(1).max(30) })).query(async ({ input }) => {
      const db = await requireDb();
      return db.select({ id: users.id, isVerified: users.isVerified }).from(users).where(and(inArray(users.id, input.userIds), eq(users.status, "active")));
    }),
  }),
  posts: router({
    create: protectedProcedure.input(z.object({
      content: z.string().trim().max(1000),
      media: z.array(z.object({ objectKey: z.string().min(1).max(512), mediaType: z.enum(["image", "video"]), mimeType: z.string().min(1).max(120), byteSize: z.number().int().positive().max(12 * 1024 * 1024) })).max(1).default([]),
      collaboratorUsername: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/, "Informe um @usuário válido.").optional(),
    }).refine(value => value.media.length > 0 || value.content.length > 0, "Escreva um texto ou anexe uma foto ou vídeo para publicar.")).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      let collaborator: { id: number } | undefined;
      if (input.collaboratorUsername) {
        const [candidate] = await db.select({ id: users.id }).from(users)
          .where(and(eq(users.username, input.collaboratorUsername), eq(users.status, "active"))).limit(1);
        if (!candidate) throw new TRPCError({ code: "NOT_FOUND", message: "Não encontrei uma conta ativa com esse nome de usuário." });
        if (candidate.id === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "Você não pode convidar sua própria conta como colaborador." });
        collaborator = candidate;
      }
      if (input.media.length) {
        const keys = input.media.map(item => item.objectKey);
        if (new Set(keys).size !== keys.length || keys.some(key => !key.startsWith(`users/${ctx.user.id}/post/`))) throw new TRPCError({ code: "FORBIDDEN", message: "Arquivo de outra conta ou finalidade." });
        const owned = await db.select().from(mediaUploads).where(and(inArray(mediaUploads.objectKey, keys), eq(mediaUploads.ownerId, ctx.user.id), eq(mediaUploads.purpose, "post"), isNull(mediaUploads.attachedAt)));
        if (owned.length !== input.media.length || input.media.some(file => !owned.some(item => item.objectKey === file.objectKey && item.mediaType === file.mediaType && item.mimeType === file.mimeType && item.byteSize === file.byteSize))) throw new TRPCError({ code: "BAD_REQUEST", message: "Arquivo enviado expirou ou não pertence a esta conta." });
      }
      return db.transaction(async tx => {
        const created = await tx.insert(posts).values({ authorId: ctx.user.id, content: input.content }).$returningId();
        const postId = created[0]?.id;
        if (!postId) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível criar a publicação." });
        if (input.media.length) {
          await tx.insert(postMedia).values(input.media.map((item, position) => ({ postId, ownerId: ctx.user.id, objectKey: item.objectKey, mediaType: item.mediaType, mimeType: item.mimeType, byteSize: item.byteSize, position })));
          await tx.update(mediaUploads).set({ attachedAt: new Date() }).where(inArray(mediaUploads.objectKey, input.media.map(item => item.objectKey)));
        }
        if (collaborator) {
          const createdAt = new Date();
          await tx.insert(postCollaborators).values({ postId, userId: collaborator.id, invitedById: ctx.user.id, createdAt });
          await tx.insert(notifications).values({ recipientId: collaborator.id, actorId: ctx.user.id, type: "collab_invite", postId, message: "convidou você para colaborar em uma publicação. Ao aceitar, ela aparecerá nos dois perfis.", dedupeKey: `collab:${postId}:${collaborator.id}`, createdAt });
        }
        return { id: postId, collaboratorInvited: Boolean(collaborator) };
      });
    }),
    respondToCollaboration: protectedProcedure.input(z.object({ postId: z.number().int().positive(), accept: z.boolean() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      return db.transaction(async tx => {
        const [invite] = await tx.select({ id: postCollaborators.id, status: postCollaborators.status }).from(postCollaborators)
          .where(and(eq(postCollaborators.postId, input.postId), eq(postCollaborators.userId, ctx.user.id))).limit(1).for("update");
        if (!invite) throw new TRPCError({ code: "NOT_FOUND", message: "O convite de colaboração não foi encontrado." });
        if (invite.status !== "pending") throw new TRPCError({ code: "CONFLICT", message: "Este convite já foi respondido." });
        const respondedAt = new Date();
        await tx.update(postCollaborators).set({ status: input.accept ? "accepted" : "rejected", respondedAt }).where(eq(postCollaborators.id, invite.id));
        await tx.update(notifications).set({ readAt: respondedAt }).where(and(eq(notifications.recipientId, ctx.user.id), eq(notifications.postId, input.postId), eq(notifications.type, "collab_invite"), isNull(notifications.readAt)));
        return { success: true, accepted: input.accept };
      });
    }),
    removeMine: protectedProcedure.input(z.object({ postId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const ownPost = await db.select({ id: posts.id }).from(posts).where(and(eq(posts.id, input.postId), eq(posts.authorId, ctx.user.id), eq(posts.status, "visible"))).limit(1);
      if (!ownPost[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Publicação não encontrada ou não pertence a esta conta." });
      await db.update(posts).set({ status: "removed" }).where(eq(posts.id, ownPost[0].id));
      return { success: true };
    }),
    listComments: publicProcedure.input(z.object({ postId: z.number().int().positive() })).query(async ({ input }) => {
      const db = await requireDb();
      const rows = await db.select({ id: comments.id, content: comments.content, createdAt: comments.createdAt, name: users.name, username: users.username, avatarUrl: users.avatarUrl, loginMethod: users.loginMethod })
        .from(comments).innerJoin(users, eq(comments.authorId, users.id))
        .where(and(eq(comments.postId, input.postId), eq(comments.status, "visible"), eq(users.status, "active")))
        .orderBy(desc(comments.createdAt)).limit(50);
      return rows.map(({ loginMethod, ...comment }) => ({ ...comment, isBot: loginMethod === DEMO_BOT_LOGIN_METHOD }));
    }),
    toggleLike: protectedProcedure.input(z.object({ postId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      return db.transaction(async tx => {
        const [post] = await tx.select().from(posts).where(and(eq(posts.id, input.postId), eq(posts.status, "visible"))).limit(1).for("update");
        if (!post) throw new TRPCError({ code: "NOT_FOUND", message: "Publicação não encontrada." });
        const [existing] = await tx.select({ id: likes.id }).from(likes).where(and(eq(likes.userId, ctx.user.id), eq(likes.postId, input.postId))).limit(1);
        if (existing) {
          await tx.delete(likes).where(eq(likes.id, existing.id));
          return { liked: false };
        }
        await tx.insert(likes).values({ userId: ctx.user.id, postId: input.postId });
        if (post.authorId !== ctx.user.id) await createNotification(tx, { recipientId: post.authorId, actorId: ctx.user.id, type: "like", postId: input.postId });
        return { liked: true };
      });
    }),
    comment: protectedProcedure.input(z.object({ postId: z.number().int().positive(), content: z.string().trim().min(1).max(1000) })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      return db.transaction(async tx => {
        const [post] = await tx.select().from(posts).where(and(eq(posts.id, input.postId), eq(posts.status, "visible"))).limit(1).for("update");
        if (!post) throw new TRPCError({ code: "NOT_FOUND", message: "Publicação não encontrada." });
        await tx.insert(comments).values({ postId: input.postId, authorId: ctx.user.id, content: input.content });
        if (post.authorId !== ctx.user.id) await createNotification(tx, { recipientId: post.authorId, actorId: ctx.user.id, type: "comment", postId: input.postId });
        return { success: true };
      });
    }),
    share: protectedProcedure.input(z.object({ postId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      return db.transaction(async tx => {
        const [post] = await tx.select().from(posts).where(and(eq(posts.id, input.postId), eq(posts.status, "visible"))).limit(1).for("update");
        if (!post) throw new TRPCError({ code: "NOT_FOUND", message: "Publicação não encontrada." });
        await tx.insert(shares).values({ userId: ctx.user.id, postId: input.postId });
        if (post.authorId !== ctx.user.id) await createNotification(tx, { recipientId: post.authorId, actorId: ctx.user.id, type: "share", postId: input.postId });
        return { success: true };
      });
    }),
  }),
  users: router({
    presenceHeartbeat: protectedProcedure.mutation(async ({ ctx }) => {
      limitAuth(String(ctx.user.id), "presence-heartbeat", 180);
      const db = await requireDb();
      const now = new Date();
      await db.insert(userPresence).values({ userId: ctx.user.id, lastSeenAt: now })
        .onDuplicateKeyUpdate({ set: { lastSeenAt: now } });
      return { success: true };
    }),
    search: publicProcedure.input(z.object({ query: z.string().trim().min(2).max(60) })).query(async ({ input }) => {
      const db = await requireDb();
      const term = input.query.trim().replace(/^@+/, "");
      if (term.length < 2) return [];
      const escaped = term.replace(/[\\%_]/g, "\\$&");
      const pattern = `%${escaped}%`;
      const matches = await db.select({ id: users.id, name: users.name, username: users.username, avatarUrl: users.avatarUrl, isVerified: users.isVerified, loginMethod: users.loginMethod })
        .from(users)
        .where(and(eq(users.status, "active"), isNotNull(users.username), or(like(users.username, pattern.toLowerCase()), like(users.name, pattern))))
        .orderBy(desc(users.createdAt))
        .limit(20);
      return matches.map(({ loginMethod, ...person }) => ({ ...person, isBot: loginMethod === DEMO_BOT_LOGIN_METHOD }));
    }),
    suggestions: protectedProcedure.query(async ({ ctx }) => {
      const db = await requireDb();
      const followingRows = await db.select({ followedId: follows.followedId }).from(follows).where(eq(follows.followerId, ctx.user.id));
      const followingIds = followingRows.map(row => row.followedId);
      const excludedIds = [ctx.user.id, ...followingIds];
      const mutualSuggestions = followingIds.length ? await db.select({
        id: users.id, name: users.name, username: users.username, avatarUrl: users.avatarUrl, isVerified: users.isVerified, loginMethod: users.loginMethod, mutualCount: count(follows.id),
      }).from(follows).innerJoin(users, eq(follows.followedId, users.id))
        .where(and(inArray(follows.followerId, followingIds), eq(users.status, "active"), isNotNull(users.username), notInArray(users.id, excludedIds)))
        .groupBy(users.id)
        .orderBy(desc(count(follows.id)), desc(users.createdAt))
        .limit(8) : [];
      if (mutualSuggestions.length >= 8) return mutualSuggestions.map(({ loginMethod, ...person }) => ({ ...person, isBot: loginMethod === DEMO_BOT_LOGIN_METHOD }));
      const mutualIds = mutualSuggestions.map(person => person.id);
      const fallback = await db.select({
        id: users.id, name: users.name, username: users.username, avatarUrl: users.avatarUrl, isVerified: users.isVerified, loginMethod: users.loginMethod,
      }).from(users)
        .where(and(eq(users.status, "active"), isNotNull(users.username), notInArray(users.id, [...excludedIds, ...mutualIds])))
        .orderBy(desc(users.createdAt))
        .limit(8 - mutualSuggestions.length);
      return [...mutualSuggestions.map(({ loginMethod, ...person }) => ({ ...person, isBot: loginMethod === DEMO_BOT_LOGIN_METHOD })), ...fallback.map(({ loginMethod, ...person }) => ({ ...person, isBot: loginMethod === DEMO_BOT_LOGIN_METHOD, mutualCount: 0 }))];
    }),
    following: protectedProcedure.query(async ({ ctx }) => {
      const db = await requireDb();
      const people = await db.select({ id: users.id, name: users.name, username: users.username, avatarUrl: users.avatarUrl, isVerified: users.isVerified, loginMethod: users.loginMethod })
        .from(follows).innerJoin(users, eq(follows.followedId, users.id))
        .where(and(eq(follows.followerId, ctx.user.id), eq(users.status, "active"), isNotNull(users.username)))
        .orderBy(desc(follows.createdAt));
      return people.map(({ loginMethod, ...person }) => ({ ...person, isBot: loginMethod === DEMO_BOT_LOGIN_METHOD }));
    }),
    chatSuggestions: protectedProcedure.query(async ({ ctx }) => {
      const db = await requireDb();
      const [followingRows, followerRows] = await Promise.all([
        db.select({ userId: follows.followedId }).from(follows).where(eq(follows.followerId, ctx.user.id)),
        db.select({ userId: follows.followerId }).from(follows).where(eq(follows.followedId, ctx.user.id)),
      ]);
      const followerIds = new Set(followerRows.map(row => row.userId));
      const mutualIds = followingRows.map(row => row.userId).filter(userId => followerIds.has(userId));
      if (!mutualIds.length) return [];
      const people = await db.select({ id: users.id, name: users.name, username: users.username, avatarUrl: users.avatarUrl, isVerified: users.isVerified, loginMethod: users.loginMethod })
        .from(users).where(and(inArray(users.id, mutualIds), eq(users.status, "active"), isNotNull(users.username)))
        .orderBy(desc(users.createdAt)).limit(100);
      const onlineIds = await getOnlineUserIds(db, people.map(person => person.id));
      return people.map(({ loginMethod, ...person }) => ({ ...person, isBot: loginMethod === DEMO_BOT_LOGIN_METHOD, isOnline: onlineIds.has(person.id) }));
    }),
    liveStatus: publicProcedure.input(z.object({ username: z.string().trim().min(3).max(30) })).query(async ({ input }) => {
      const db = await requireDb();
      const [target] = await db.select({ id: users.id, isVerified: users.isVerified, followerCountTestValue: users.followerCountTestValue, followingCountTestValue: users.followingCountTestValue })
        .from(users)
        .where(and(eq(users.username, input.username.toLowerCase()), eq(users.status, "active")))
        .limit(1);
      if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "Perfil não encontrado." });
      const [[followers], [following]] = await Promise.all([
        db.select({ value: count() }).from(follows).where(eq(follows.followedId, target.id)),
        db.select({ value: count() }).from(follows).where(eq(follows.followerId, target.id)),
      ]);
      return {
        isVerified: target.isVerified,
        followers: target.followerCountTestValue ?? Number(followers?.value ?? 0),
        following: target.followingCountTestValue ?? Number(following?.value ?? 0),
      };
    }),
    profile: publicProcedure.input(z.object({ username: z.string().min(3).max(30) })).query(async ({ input, ctx }) => {
      const db = await requireDb();
      const result = await db.select().from(users).where(eq(users.username, input.username.toLowerCase())).limit(1);
      if (!result[0] || result[0].status !== "active") throw new TRPCError({ code: "NOT_FOUND", message: "Perfil não encontrado." });
      const target = result[0];
      const profilePostMatch = or(
        eq(posts.authorId, target.id),
        inArray(posts.id, db.select({ postId: postCollaborators.postId }).from(postCollaborators).where(and(eq(postCollaborators.userId, target.id), eq(postCollaborators.status, "accepted")))),
      );
      const [postCount] = await db.select({ value: count() }).from(posts).where(and(eq(posts.status, "visible"), profilePostMatch));
      const [followers] = await db.select({ value: count() }).from(follows).where(eq(follows.followedId, target.id));
      const realFollowers = Number(followers?.value ?? 0);
      const displayedFollowers = target.followerCountTestValue ?? realFollowers;
      const [following] = await db.select({ value: count() }).from(follows).where(eq(follows.followerId, target.id));
      const displayedFollowing = target.followingCountTestValue ?? Number(following?.value ?? 0);
      const isFollowing = ctx.user ? (await db.select({ id: follows.id }).from(follows).where(and(eq(follows.followerId, ctx.user.id), eq(follows.followedId, target.id))).limit(1)).length > 0 : false;
      const recentPosts = await db.select({ id: posts.id, authorId: posts.authorId, authorName: users.name, authorUsername: users.username, content: posts.content, createdAt: posts.createdAt })
        .from(posts).innerJoin(users, eq(posts.authorId, users.id)).where(and(eq(posts.status, "visible"), profilePostMatch)).orderBy(desc(posts.createdAt)).limit(30);
      const collaboratorRows = recentPosts.length ? await db.select({ postId: postCollaborators.postId, userId: postCollaborators.userId, name: users.name, username: users.username })
        .from(postCollaborators).innerJoin(users, eq(postCollaborators.userId, users.id))
        .where(and(inArray(postCollaborators.postId, recentPosts.map(post => post.id)), eq(postCollaborators.status, "accepted"))) : [];
      const activity = await Promise.all(recentPosts.map(async post => {
        const media = await db.select({ id: postMedia.id, objectKey: postMedia.objectKey, mediaType: postMedia.mediaType, mimeType: postMedia.mimeType }).from(postMedia).where(eq(postMedia.postId, post.id)).orderBy(postMedia.position);
        const collaborators = collaboratorRows.filter(collaborator => collaborator.postId === post.id).map(({ postId: _postId, ...collaborator }) => collaborator);
        return { ...post, collaborators, media: media.map(item => ({ ...item, url: `/manus-storage/${item.objectKey}` })) };
      }));
      return { ...publicUser(target), posts: Number(postCount?.value ?? 0), followers: displayedFollowers, following: displayedFollowing, isFollowing, activity };
    }),
    updateProfile: protectedProcedure.input(z.object({ name: z.string().trim().min(2).max(60), username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/), bio: z.string().trim().max(240) })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const conflict = await db.select({ id: users.id }).from(users).where(eq(users.username, input.username)).limit(1);
      if (conflict[0] && conflict[0].id !== ctx.user.id) throw new TRPCError({ code: "CONFLICT", message: "Esse nome de usuário já está em uso." });
      await db.update(users).set({ name: input.name, username: input.username, bio: input.bio }).where(eq(users.id, ctx.user.id));
      return { success: true };
    }),
    toggleFollow: protectedProcedure.input(z.object({ userId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      if (ctx.user.id === input.userId) throw new TRPCError({ code: "BAD_REQUEST", message: "Você não pode seguir a si mesmo." });
      const db = await requireDb();
      return db.transaction(async tx => {
        const [target] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, input.userId), eq(users.status, "active"))).limit(1).for("update");
        if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "Perfil não encontrado." });
        const [existing] = await tx.select({ id: follows.id }).from(follows).where(and(eq(follows.followerId, ctx.user.id), eq(follows.followedId, input.userId))).limit(1);
        if (existing) {
          await tx.delete(follows).where(eq(follows.id, existing.id));
          return { following: false };
        }
        await tx.insert(follows).values({ followerId: ctx.user.id, followedId: input.userId });
        await createNotification(tx, { recipientId: input.userId, actorId: ctx.user.id, type: "follow" });
        return { following: true };
      });
    }),
  }),
  notifications: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      const db = await requireDb();
      const rows = await db.select({ id: notifications.id, actorId: notifications.actorId, type: notifications.type, postId: notifications.postId, message: notifications.message, readAt: notifications.readAt, createdAt: notifications.createdAt, actorName: users.name, actorUsername: users.username, actorAvatarUrl: users.avatarUrl, actorLoginMethod: users.loginMethod, collaborationStatus: postCollaborators.status })
        .from(notifications)
        .innerJoin(users, eq(notifications.actorId, users.id))
        .leftJoin(postCollaborators, and(eq(postCollaborators.postId, notifications.postId), eq(postCollaborators.userId, notifications.recipientId), eq(notifications.type, "collab_invite")))
        .where(eq(notifications.recipientId, ctx.user.id)).orderBy(desc(notifications.createdAt)).limit(30);
      const followActorIds = Array.from(new Set(rows.filter(item => item.type === "follow").map(item => item.actorId)));
      const followedActors = followActorIds.length ? await db.select({ followedId: follows.followedId }).from(follows)
        .where(and(eq(follows.followerId, ctx.user.id), inArray(follows.followedId, followActorIds))) : [];
      const followedActorIds = new Set(followedActors.map(item => item.followedId));
      const seen = new Set<string>();
      return rows.filter(item => {
        if (item.type === "creator_approved" || item.type === "creator_rejected") return true;
        const key = `${item.actorId}:${item.type}:${item.postId ?? "profile"}:${Math.floor(new Date(item.createdAt).getTime() / 300_000)}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }).map(({ actorLoginMethod, ...item }) => {
        const isPlatformNotice = item.type === "creator_approved" || item.type === "creator_rejected";
        return {
          ...item,
          actorName: isPlatformNotice ? "TheSlap Plataform" : item.actorName,
          actorUsername: isPlatformNotice ? null : item.actorUsername,
          actorAvatarUrl: isPlatformNotice ? null : item.actorAvatarUrl,
          isPlatformNotice,
          isVerified: isPlatformNotice,
          isBot: !isPlatformNotice && actorLoginMethod === DEMO_BOT_LOGIN_METHOD,
          isFollowingActor: !isPlatformNotice && followedActorIds.has(item.actorId),
        };
      });
    }),
    markRead: protectedProcedure.mutation(async ({ ctx }) => {
      const db = await requireDb();
      await db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.recipientId, ctx.user.id), isNull(notifications.readAt)));
      return { success: true };
    }),
  }),
  messages: router({
    deleteConversation: protectedProcedure.input(z.object({ peerId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      if (input.peerId === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "Não é possível excluir uma conversa consigo mesmo." });
      const db = await requireDb();
      const [peer] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, input.peerId), eq(users.status, "active"))).limit(1);
      if (!peer) throw new TRPCError({ code: "NOT_FOUND", message: "Essa conversa não está disponível." });
      const [latest] = await db.select({ id: directMessages.id }).from(directMessages)
        .where(or(and(eq(directMessages.senderId, ctx.user.id), eq(directMessages.recipientId, peer.id)), and(eq(directMessages.senderId, peer.id), eq(directMessages.recipientId, ctx.user.id))))
        .orderBy(desc(directMessages.id)).limit(1);
      if (!latest) throw new TRPCError({ code: "NOT_FOUND", message: "A conversa não foi encontrada." });
      const now = new Date();
      await db.insert(deletedConversations).values({ userId: ctx.user.id, peerId: peer.id, lastMessageId: latest.id, deletedAt: now })
        .onDuplicateKeyUpdate({ set: { lastMessageId: latest.id, deletedAt: now } });
      await db.update(directMessages).set({ readAt: now }).where(and(eq(directMessages.senderId, peer.id), eq(directMessages.recipientId, ctx.user.id), isNull(directMessages.readAt)));
      return { success: true };
    }),
    conversations: protectedProcedure.query(async ({ ctx }) => {
      const db = await requireDb();
      const rows = await db.select({ id: directMessages.id, senderId: directMessages.senderId, recipientId: directMessages.recipientId, content: directMessages.content, mediaUrl: directMessages.mediaUrl, mediaType: directMessages.mediaType, replyToId: directMessages.replyToId, createdAt: directMessages.createdAt, readAt: directMessages.readAt })
        .from(directMessages).where(or(eq(directMessages.senderId, ctx.user.id), eq(directMessages.recipientId, ctx.user.id))).orderBy(desc(directMessages.createdAt)).limit(500);
      if (!rows.length) return [];
      const deletedRows = await db.select({ peerId: deletedConversations.peerId, lastMessageId: deletedConversations.lastMessageId }).from(deletedConversations).where(eq(deletedConversations.userId, ctx.user.id));
      const hiddenThrough = new Map(deletedRows.map(row => [row.peerId, row.lastMessageId]));
      const visibleRows = rows.filter(row => row.id > (hiddenThrough.get(row.senderId === ctx.user.id ? row.recipientId : row.senderId) ?? 0));
      if (!visibleRows.length) return [];
      const peerIds = Array.from(new Set(visibleRows.map(row => row.senderId === ctx.user.id ? row.recipientId : row.senderId)));
      const peers = await db.select({ id: users.id, name: users.name, username: users.username, avatarUrl: users.avatarUrl, isVerified: users.isVerified, loginMethod: users.loginMethod })
        .from(users).where(and(inArray(users.id, peerIds), eq(users.status, "active")));
      const onlineIds = await getOnlineUserIds(db, peers.map(peer => peer.id));
      const unreadRows = await db.select({ senderId: directMessages.senderId, total: count() }).from(directMessages)
        .where(and(eq(directMessages.recipientId, ctx.user.id), isNull(directMessages.readAt))).groupBy(directMessages.senderId);
      const latest = new Map<number, typeof rows[number]>();
      for (const row of visibleRows) {
        const peerId = row.senderId === ctx.user.id ? row.recipientId : row.senderId;
        if (!latest.has(peerId)) latest.set(peerId, row);
      }
      return peers.flatMap(peer => {
        const message = latest.get(peer.id);
        if (!message) return [];
        const { loginMethod, ...publicPeer } = peer;
        return [{ peer: { ...publicPeer, isBot: loginMethod === DEMO_BOT_LOGIN_METHOD, isOnline: onlineIds.has(peer.id) }, latestMessage: message, unreadCount: Number(unreadRows.find(row => row.senderId === peer.id)?.total ?? 0) }];
      }).sort((a, b) => b.latestMessage.createdAt.getTime() - a.latestMessage.createdAt.getTime());
    }),
    thread: protectedProcedure.input(z.object({ username: z.string().trim().toLowerCase().min(3).max(30) })).query(async ({ ctx, input }) => {
      const db = await requireDb();
      const [peer] = await db.select({ id: users.id, name: users.name, username: users.username, avatarUrl: users.avatarUrl, isVerified: users.isVerified, loginMethod: users.loginMethod })
        .from(users).where(and(eq(users.username, input.username), eq(users.status, "active"))).limit(1);
      if (!peer || peer.id === ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "Essa conversa não está disponível." });
      const onlineIds = await getOnlineUserIds(db, [peer.id]);
      const { loginMethod, ...publicPeer } = peer;
      const [deleted] = await db.select({ lastMessageId: deletedConversations.lastMessageId }).from(deletedConversations)
        .where(and(eq(deletedConversations.userId, ctx.user.id), eq(deletedConversations.peerId, peer.id))).limit(1);
      const rows = await db.select({ id: directMessages.id, senderId: directMessages.senderId, recipientId: directMessages.recipientId, content: directMessages.content, mediaUrl: directMessages.mediaUrl, mediaType: directMessages.mediaType, replyToId: directMessages.replyToId, createdAt: directMessages.createdAt, readAt: directMessages.readAt })
        .from(directMessages).where(or(and(eq(directMessages.senderId, ctx.user.id), eq(directMessages.recipientId, peer.id)), and(eq(directMessages.senderId, peer.id), eq(directMessages.recipientId, ctx.user.id))))
        .orderBy(desc(directMessages.createdAt)).limit(100);
      const visibleRows = deleted ? rows.filter(row => row.id > deleted.lastMessageId) : rows;
      return { peer: { ...publicPeer, isBot: loginMethod === DEMO_BOT_LOGIN_METHOD, isOnline: onlineIds.has(peer.id) }, messages: visibleRows.reverse() };
    }),
    send: protectedProcedure.input(z.object({ username: z.string().trim().toLowerCase().min(3).max(30), content: z.string().trim().max(2000).default(""), mediaUrl: z.string().max(512).optional(), mediaType: z.enum(["image", "video", "audio"]).optional(), replyToId: z.number().int().positive().optional() }).refine(x => !!x.content || !!x.mediaUrl)).mutation(async ({ ctx, input }) => {
      limitAuth(String(ctx.user.id), "direct-messages", 100);
      const db = await requireDb();
      const [peer] = await db.select({ id: users.id, loginMethod: users.loginMethod }).from(users).where(and(eq(users.username, input.username), eq(users.status, "active"))).limit(1);
      if (!peer || peer.id === ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "Destinatário indisponível." });
      if (peer.loginMethod === DEMO_BOT_LOGIN_METHOD) throw new TRPCError({ code: "BAD_REQUEST", message: "Essa conta automatizada de demonstração não recebe mensagens diretas." });
      if (input.replyToId) {
        const [reply] = await db.select({ id: directMessages.id }).from(directMessages).where(and(eq(directMessages.id, input.replyToId), or(and(eq(directMessages.senderId, ctx.user.id), eq(directMessages.recipientId, peer.id)), and(eq(directMessages.senderId, peer.id), eq(directMessages.recipientId, ctx.user.id))))).limit(1);
        if (!reply) throw new TRPCError({ code: "NOT_FOUND", message: "A mensagem escolhida para responder não está nesta conversa." });
      }
      if (input.mediaUrl) {
        const prefix = "/manus-storage/";
        const objectKey = input.mediaUrl.startsWith(prefix) ? input.mediaUrl.slice(prefix.length) : "";
        const [upload] = objectKey ? await db.select({ mediaType: mediaUploads.mediaType }).from(mediaUploads).where(and(eq(mediaUploads.ownerId, ctx.user.id), eq(mediaUploads.objectKey, objectKey), eq(mediaUploads.purpose, "message"))).limit(1) : [];
        if (!upload || upload.mediaType !== input.mediaType) throw new TRPCError({ code: "FORBIDDEN", message: "Anexo inválido ou não pertence à sua conta." });
        await db.update(mediaUploads).set({ attachedAt: new Date() }).where(and(eq(mediaUploads.ownerId, ctx.user.id), eq(mediaUploads.objectKey, objectKey)));
      }
      const created = await db.insert(directMessages).values({ senderId: ctx.user.id, recipientId: peer.id, content: input.content || "", mediaUrl: input.mediaUrl, mediaType: input.mediaType, replyToId: input.replyToId }).$returningId();
      return { id: created[0]?.id };
    }),
    delete: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => { const db = await requireDb(); await db.delete(directMessages).where(and(eq(directMessages.id, input.id), eq(directMessages.senderId, ctx.user.id))); return { success: true }; }),
    markRead: protectedProcedure.input(z.object({ username: z.string().trim().toLowerCase().min(3).max(30) })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const [peer] = await db.select({ id: users.id }).from(users).where(and(eq(users.username, input.username), eq(users.status, "active"))).limit(1);
      if (!peer || peer.id === ctx.user.id) return { success: true };
      await db.update(directMessages).set({ readAt: new Date() }).where(and(eq(directMessages.senderId, peer.id), eq(directMessages.recipientId, ctx.user.id), isNull(directMessages.readAt)));
      return { success: true };
    }),
    groupConversations: protectedProcedure.query(async ({ ctx }) => {
      const db = await requireDb();
      const memberships = await db.select({ groupId: messageGroups.id, name: messageGroups.name, createdById: messageGroups.createdById, createdAt: messageGroups.createdAt })
        .from(messageGroupMembers).innerJoin(messageGroups, eq(messageGroupMembers.groupId, messageGroups.id))
        .where(eq(messageGroupMembers.userId, ctx.user.id)).orderBy(desc(messageGroups.createdAt)).limit(50);
      if (!memberships.length) return [];
      const groupIds = memberships.map(item => item.groupId);
      const [latestRows, memberCounts, unreadCounts] = await Promise.all([
        db.select({ groupId: messageGroupMessages.groupId, id: messageGroupMessages.id, senderId: messageGroupMessages.senderId, content: messageGroupMessages.content, createdAt: messageGroupMessages.createdAt, senderName: users.name, senderUsername: users.username })
          .from(messageGroupMessages).innerJoin(users, eq(messageGroupMessages.senderId, users.id))
          .where(inArray(messageGroupMessages.groupId, groupIds)).orderBy(desc(messageGroupMessages.createdAt)).limit(1000),
        db.select({ groupId: messageGroupMembers.groupId, total: count() }).from(messageGroupMembers)
          .where(inArray(messageGroupMembers.groupId, groupIds)).groupBy(messageGroupMembers.groupId),
        db.select({ groupId: messageGroupMessages.groupId, total: count() }).from(messageGroupMessages)
          .innerJoin(messageGroupMembers, and(eq(messageGroupMembers.groupId, messageGroupMessages.groupId), eq(messageGroupMembers.userId, ctx.user.id)))
          .where(and(inArray(messageGroupMessages.groupId, groupIds), ne(messageGroupMessages.senderId, ctx.user.id), or(isNull(messageGroupMembers.lastReadAt), gt(messageGroupMessages.createdAt, messageGroupMembers.lastReadAt))))
          .groupBy(messageGroupMessages.groupId),
      ]);
      const latestByGroup = new Map<number, typeof latestRows[number]>();
      for (const row of latestRows) if (!latestByGroup.has(row.groupId)) latestByGroup.set(row.groupId, row);
      return memberships.map(group => ({
        ...group,
        memberCount: Number(memberCounts.find(item => item.groupId === group.groupId)?.total ?? 0),
        unreadCount: Number(unreadCounts.find(item => item.groupId === group.groupId)?.total ?? 0),
        latestMessage: latestByGroup.get(group.groupId) ?? null,
      }));
    }),
    groupThread: protectedProcedure.input(z.object({ groupId: z.number().int().positive() })).query(async ({ ctx, input }) => {
      const db = await requireDb();
      const [group] = await db.select({ id: messageGroups.id, name: messageGroups.name, createdById: messageGroups.createdById, createdAt: messageGroups.createdAt })
        .from(messageGroups).innerJoin(messageGroupMembers, and(eq(messageGroupMembers.groupId, messageGroups.id), eq(messageGroupMembers.userId, ctx.user.id)))
        .where(eq(messageGroups.id, input.groupId)).limit(1);
      if (!group) throw new TRPCError({ code: "NOT_FOUND", message: "Grupo não encontrado ou você não participa dele." });
      const [members, rows] = await Promise.all([
        db.select({ id: users.id, name: users.name, username: users.username, avatarUrl: users.avatarUrl, role: messageGroupMembers.role })
          .from(messageGroupMembers).innerJoin(users, eq(messageGroupMembers.userId, users.id))
          .where(and(eq(messageGroupMembers.groupId, input.groupId), eq(users.status, "active"))).orderBy(messageGroupMembers.createdAt),
        db.select({ id: messageGroupMessages.id, senderId: messageGroupMessages.senderId, content: messageGroupMessages.content, createdAt: messageGroupMessages.createdAt, senderName: users.name, senderUsername: users.username, senderAvatarUrl: users.avatarUrl })
          .from(messageGroupMessages).innerJoin(users, eq(messageGroupMessages.senderId, users.id))
          .where(eq(messageGroupMessages.groupId, input.groupId)).orderBy(desc(messageGroupMessages.createdAt)).limit(100),
      ]);
      return { group: { ...group, memberCount: members.length }, members, messages: rows.reverse() };
    }),
    sendGroup: protectedProcedure.input(z.object({ groupId: z.number().int().positive(), content: z.string().trim().min(1).max(2000) })).mutation(async ({ ctx, input }) => {
      limitAuth(String(ctx.user.id), "group-messages", 100);
      const db = await requireDb();
      const [membership] = await db.select({ id: messageGroupMembers.id }).from(messageGroupMembers)
        .where(and(eq(messageGroupMembers.groupId, input.groupId), eq(messageGroupMembers.userId, ctx.user.id))).limit(1);
      if (!membership) throw new TRPCError({ code: "FORBIDDEN", message: "Você não participa deste grupo." });
      const created = await db.insert(messageGroupMessages).values({ groupId: input.groupId, senderId: ctx.user.id, content: input.content }).$returningId();
      return { id: created[0]?.id };
    }),
    deleteGroupMessage: protectedProcedure.input(z.object({ groupId: z.number().int().positive(), id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const [membership] = await db.select({ id: messageGroupMembers.id }).from(messageGroupMembers)
        .where(and(eq(messageGroupMembers.groupId, input.groupId), eq(messageGroupMembers.userId, ctx.user.id))).limit(1);
      if (!membership) throw new TRPCError({ code: "FORBIDDEN", message: "Você não participa deste grupo." });
      await db.delete(messageGroupMessages).where(and(eq(messageGroupMessages.id, input.id), eq(messageGroupMessages.groupId, input.groupId), eq(messageGroupMessages.senderId, ctx.user.id)));
      return { success: true };
    }),
    markGroupRead: protectedProcedure.input(z.object({ groupId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await db.update(messageGroupMembers).set({ lastReadAt: new Date() }).where(and(eq(messageGroupMembers.groupId, input.groupId), eq(messageGroupMembers.userId, ctx.user.id)));
      return { success: true };
    }),
  }),
  creators: router({
    submitApplication: protectedProcedure.input(z.object({
      fullName: z.string().trim().min(2).max(120), username: z.string().trim().regex(/^[a-zA-Z0-9_.]{1,30}$/),
      email: z.string().trim().email().max(320), phone: z.string().trim().min(7).max(32), age: z.number().int().min(18, "A idade mínima para se inscrever é 18 anos.").max(60, "A idade máxima para se inscrever é 60 anos."),
      instagramUrl: z.string().url().max(512), youtubeUrl: z.string().url().max(512), tiktokUrl: z.string().url().max(512),
      contentDescription: z.string().trim().min(20).max(2000),
    })).mutation(async ({ ctx, input }) => {
      limitAuth(String(ctx.user.id), "creator-application", 3);
      if (input.username.toLowerCase() !== (ctx.user.username ?? "").toLowerCase()) throw new TRPCError({ code: "BAD_REQUEST", message: "O nome de usuário deve corresponder à conta conectada." });
      for (const [field, value, allowed] of [["Instagram", input.instagramUrl, ["instagram.com", "www.instagram.com"]], ["YouTube", input.youtubeUrl, ["youtube.com", "www.youtube.com", "youtu.be"]], ["TikTok", input.tiktokUrl, ["tiktok.com", "www.tiktok.com"]]] as const) {
        let host = ""; try { host = new URL(value).hostname.toLowerCase(); } catch { /* validated by Zod */ }
        if (!allowed.includes(host as never)) throw new TRPCError({ code: "BAD_REQUEST", message: `Informe um link válido do ${field}.` });
      }
      const db = await requireDb();
      const [recentRejection] = await db.select({ reviewedAt: creatorApplications.reviewedAt }).from(creatorApplications)
        .where(and(eq(creatorApplications.userId, ctx.user.id), eq(creatorApplications.status, "rejected"), isNotNull(creatorApplications.reviewedAt)))
        .orderBy(desc(creatorApplications.reviewedAt)).limit(1);
      if (recentRejection?.reviewedAt) {
        const nextAllowedAt = new Date(recentRejection.reviewedAt.getTime() + 14 * 24 * 60 * 60 * 1000);
        if (Date.now() < nextAllowedAt.getTime()) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: `Após uma recusa, você poderá enviar outra inscrição em ${nextAllowedAt.toLocaleDateString("pt-BR")}.` });
      }
      const created = await db.insert(creatorApplications).values({ ...input, userId: ctx.user.id }).$returningId();
      const applicationId = created[0]?.id;
      if (!applicationId) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível confirmar o salvamento da inscrição. Tente novamente." });
      return { success: true, applicationId };
    }),
  }),
  admin: router({
    creatorApplications: adminProcedure.query(async () => {
      const db = await requireDb();
      return db.select({ id: creatorApplications.id, userId: creatorApplications.userId, fullName: creatorApplications.fullName, username: creatorApplications.username, email: creatorApplications.email, phone: creatorApplications.phone, age: creatorApplications.age, instagramUrl: creatorApplications.instagramUrl, youtubeUrl: creatorApplications.youtubeUrl, tiktokUrl: creatorApplications.tiktokUrl, contentDescription: creatorApplications.contentDescription, status: creatorApplications.status, adminNote: creatorApplications.adminNote, submittedAt: creatorApplications.submittedAt, reviewedAt: creatorApplications.reviewedAt, accountUsername: users.username }).from(creatorApplications).leftJoin(users, eq(users.id, creatorApplications.userId)).orderBy(desc(creatorApplications.submittedAt)).limit(200);
    }),
    deleteCreatorApplications: adminProcedure.input(z.object({ applicationIds: z.array(z.number().int().positive()).min(1).max(200).transform(ids => Array.from(new Set(ids))) })).mutation(async ({ input }) => {
      const db = await requireDb();
      return db.transaction(async tx => {
        const [matched] = await tx.select({ value: count() }).from(creatorApplications).where(inArray(creatorApplications.id, input.applicationIds));
        const deletedCount = Number(matched?.value ?? 0);
        if (deletedCount) await tx.delete(creatorApplications).where(inArray(creatorApplications.id, input.applicationIds));
        return { success: true, deletedCount };
      });
    }),
    deleteAllCreatorApplications: adminProcedure.mutation(async () => {
      const db = await requireDb();
      return db.transaction(async tx => {
        const [total] = await tx.select({ value: count() }).from(creatorApplications);
        const deletedCount = Number(total?.value ?? 0);
        if (deletedCount) await tx.delete(creatorApplications);
        return { success: true, deletedCount };
      });
    }),
    reviewCreatorApplication: adminProcedure.input(z.object({ applicationId: z.number().int().positive(), status: z.enum(["in_review", "approved", "rejected"]), adminNote: z.string().trim().max(1000).nullable().optional() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      return db.transaction(async tx => {
        const [application] = await tx.select({ id: creatorApplications.id, userId: creatorApplications.userId, username: creatorApplications.username, status: creatorApplications.status })
          .from(creatorApplications).where(eq(creatorApplications.id, input.applicationId)).limit(1).for("update");
        if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Formulário não encontrado." });
        const changed = application.status !== input.status;
        const reviewedAt = changed ? new Date() : undefined;
        await tx.update(creatorApplications).set({ status: input.status, adminNote: input.adminNote ?? null, reviewedBy: ctx.user.id, ...(reviewedAt ? { reviewedAt } : {}) }).where(eq(creatorApplications.id, input.applicationId));
        let noticeCreated = false;
        if (changed && (input.status === "approved" || input.status === "rejected")) {
          const decisionAt = reviewedAt ?? new Date();
          const message = input.status === "approved"
            ? `(@${application.username}) Você foi aceito no programa de criadores do TheSlap, seja muito bem-vindo ao nosso time. 🧡`
            : `(@${application.username}) infelizmente você não foi aceito no programa de criadores do TheSlap por falta de requisitos, mais não desanima, uma nova solicitação pode ser feita em 14 dias! 🧡`;
          await tx.insert(notifications).values({ recipientId: application.userId, actorId: application.userId, type: input.status === "approved" ? "creator_approved" : "creator_rejected", message, dedupeKey: `creator-decision:${application.id}:${input.status}:${decisionAt.getTime()}`, createdAt: decisionAt });
          noticeCreated = true;
        }
        return { success: true, noticeCreated };
      });
    }),
    stats: adminProcedure.query(async () => {
      const db = await requireDb();
      const [userCount] = await db.select({ value: count() }).from(users);
      const [postCount] = await db.select({ value: count() }).from(posts);
      const [commentCount] = await db.select({ value: count() }).from(comments);
      const [suspendedCount] = await db.select({ value: count() }).from(users).where(eq(users.status, "suspended"));
      return { users: Number(userCount?.value ?? 0), posts: Number(postCount?.value ?? 0), comments: Number(commentCount?.value ?? 0), suspended: Number(suspendedCount?.value ?? 0) };
    }),
    users: adminProcedure.query(async ({ ctx }) => {
      const db = await requireDb();
      const people = await db.select({ id: users.id, openId: users.openId, name: users.name, username: users.username, email: users.email, role: users.role, status: users.status, isVerified: users.isVerified, loginMethod: users.loginMethod, followerCountTestValue: users.followerCountTestValue, followingCountTestValue: users.followingCountTestValue, createdAt: users.createdAt }).from(users).orderBy(desc(users.createdAt)).limit(100);
      const followerCounts = await db.select({ id: follows.followedId, value: count() }).from(follows).groupBy(follows.followedId);
      const followingCounts = await db.select({ id: follows.followerId, value: count() }).from(follows).groupBy(follows.followerId);
      return people.map(({ openId, loginMethod, ...person }) => ({ ...person, isBot: loginMethod === DEMO_BOT_LOGIN_METHOD, isProtectedDeveloper: (Boolean(ENV.ownerOpenId) && openId === ENV.ownerOpenId) || person.email?.trim().toLowerCase() === PROTECTED_DEVELOPER_EMAIL, isProtectedSupportAccount: person.email?.trim().toLowerCase() === PROTECTED_SUPPORT_EMAIL, canManageProtectedSupportAccount: ctx.user.email?.trim().toLowerCase() === PROTECTED_DEVELOPER_EMAIL, realFollowers: Number(followerCounts.find(row => row.id === person.id)?.value ?? 0), realFollowing: Number(followingCounts.find(row => row.id === person.id)?.value ?? 0) }));
    }),
    demoBots: adminProcedure.query(async () => {
      const db = await requireDb();
      return db.select({ id: users.id, name: users.name, username: users.username, status: users.status })
        .from(users).where(eq(users.loginMethod, DEMO_BOT_LOGIN_METHOD)).orderBy(desc(users.createdAt));
    }),
    searchUsers: adminProcedure.input(z.object({ search: z.string().trim().min(2).max(100) })).query(async ({ input }) => {
      const db = await requireDb();
      const escaped = input.search.replace(/[\\%_]/g, "\\$&");
      const pattern = `%${escaped}%`;
      const matches = await db.select({ id: users.id, name: users.name, username: users.username, email: users.email, role: users.role, status: users.status, loginMethod: users.loginMethod })
        .from(users)
        .where(or(like(users.name, pattern), like(users.username, pattern), like(users.email, pattern)))
        .orderBy(desc(users.createdAt))
        .limit(30);
      return matches.map(({ loginMethod, ...account }) => ({ ...account, isBot: loginMethod === DEMO_BOT_LOGIN_METHOD }));
    }),
    grantAdmin: adminProcedure.input(z.object({ userId: z.number().int().positive() })).mutation(async ({ input }) => {
      const db = await requireDb();
      const target = await db.select({ id: users.id, username: users.username, role: users.role, status: users.status, loginMethod: users.loginMethod }).from(users).where(eq(users.id, input.userId)).limit(1);
      if (!target[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Conta não encontrada." });
      if (target[0].loginMethod === DEMO_BOT_LOGIN_METHOD) throw new TRPCError({ code: "BAD_REQUEST", message: "Contas bot não podem receber privilégios administrativos." });
      if (target[0].role === "admin") throw new TRPCError({ code: "CONFLICT", message: "Essa conta já é administradora." });
      if (target[0].status !== "active") throw new TRPCError({ code: "BAD_REQUEST", message: "Reative a conta antes de conceder acesso administrativo." });
      await db.update(users).set({ role: "admin" }).where(eq(users.id, input.userId));
      return { success: true, username: target[0].username };
    }),
    deleteUserAccount: adminProcedure.input(z.object({ userId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      return db.transaction(async tx => {
        const [target] = await tx.select({ id: users.id, username: users.username, email: users.email, openId: users.openId })
          .from(users).where(eq(users.id, input.userId)).limit(1).for("update");
        if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "Conta não encontrada." });
        if (target.id === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "Não é possível excluir sua própria conta pelo painel administrativo." });
        enforceProtectedSupportAccount(ctx.user.email, target.email);
        if ((Boolean(ENV.ownerOpenId) && target.openId === ENV.ownerOpenId) || target.email?.trim().toLowerCase() === PROTECTED_DEVELOPER_EMAIL) {
          throw new TRPCError({ code: "FORBIDDEN", message: "A conta do desenvolvedor do projeto é protegida contra exclusão pelo painel." });
        }

        const authoredPosts = await tx.select({ id: posts.id }).from(posts).where(eq(posts.authorId, target.id));
        const postIds = authoredPosts.map(post => post.id);
        for (let offset = 0; offset < postIds.length; offset += 500) {
          const batch = postIds.slice(offset, offset + 500);
          await tx.delete(botScheduledPosts).where(inArray(botScheduledPosts.postId, batch));
          await tx.delete(postCollaborators).where(inArray(postCollaborators.postId, batch));
          await tx.delete(likes).where(inArray(likes.postId, batch));
          await tx.delete(comments).where(inArray(comments.postId, batch));
          await tx.delete(shares).where(inArray(shares.postId, batch));
          await tx.delete(notifications).where(inArray(notifications.postId, batch));
          await tx.delete(postMedia).where(inArray(postMedia.postId, batch));
          await tx.delete(posts).where(inArray(posts.id, batch));
        }
        const ownedGroups = await tx.select({ id: messageGroups.id }).from(messageGroups).where(eq(messageGroups.createdById, target.id));
        const groupIds = ownedGroups.map(group => group.id);
        if (groupIds.length) {
          await tx.delete(messageGroupMessages).where(inArray(messageGroupMessages.groupId, groupIds));
          await tx.delete(messageGroupMembers).where(inArray(messageGroupMembers.groupId, groupIds));
          await tx.delete(messageGroups).where(inArray(messageGroups.id, groupIds));
        }
        await tx.delete(messageGroupMessages).where(eq(messageGroupMessages.senderId, target.id));
        await tx.delete(messageGroupMembers).where(eq(messageGroupMembers.userId, target.id));
        await tx.delete(postCollaborators).where(or(eq(postCollaborators.userId, target.id), eq(postCollaborators.invitedById, target.id)));
        await tx.delete(botScheduledPosts).where(eq(botScheduledPosts.botId, target.id));
        await tx.delete(likes).where(eq(likes.userId, target.id));
        await tx.delete(comments).where(eq(comments.authorId, target.id));
        await tx.delete(shares).where(eq(shares.userId, target.id));
        await tx.delete(notifications).where(or(eq(notifications.actorId, target.id), eq(notifications.recipientId, target.id)));
        await tx.delete(follows).where(or(eq(follows.followerId, target.id), eq(follows.followedId, target.id)));
        await tx.delete(directMessages).where(or(eq(directMessages.senderId, target.id), eq(directMessages.recipientId, target.id)));
        await tx.delete(deletedConversations).where(or(eq(deletedConversations.userId, target.id), eq(deletedConversations.peerId, target.id)));
        await tx.delete(postMedia).where(eq(postMedia.ownerId, target.id));
        await tx.delete(mediaUploads).where(eq(mediaUploads.ownerId, target.id));
        await tx.update(creatorApplications).set({ reviewedBy: null }).where(eq(creatorApplications.reviewedBy, target.id));
        await tx.delete(creatorApplications).where(eq(creatorApplications.userId, target.id));
        await tx.delete(userPresence).where(eq(userPresence.userId, target.id));
        await tx.delete(sessions).where(eq(sessions.userId, target.id));
        await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, target.id));
        await tx.delete(users).where(eq(users.id, target.id));
        return { success: true as const, username: target.username ?? String(target.id), postsRemoved: postIds.length };
      });
    }),
    seedDemoBots: adminProcedure.mutation(async () => {
      try {
        return await seedDemoBots();
      } catch (error) {
        console.error("[Admin] Demo bot seeding failed", error instanceof Error ? error.message : "unknown error");
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível criar os bots de demonstração." });
      }
    }),
    deleteDemoBot: adminProcedure.input(z.object({ userId: z.number().int().positive() })).mutation(async ({ input }) => {
      const db = await requireDb();
      const result = await db.transaction(async tx => {
        const [target] = await tx.select({ id: users.id, username: users.username, loginMethod: users.loginMethod })
          .from(users).where(eq(users.id, input.userId)).limit(1).for("update");
        if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "Conta não encontrada." });
        if (target.loginMethod !== DEMO_BOT_LOGIN_METHOD) throw new TRPCError({ code: "FORBIDDEN", message: "Esta função só pode excluir contas bot." });
        const authoredPosts = await tx.select({ id: posts.id }).from(posts).where(eq(posts.authorId, target.id)).for("update");
        const postIds = authoredPosts.map(post => post.id);
        for (let offset = 0; offset < postIds.length; offset += 500) {
          const batch = postIds.slice(offset, offset + 500);
          await tx.delete(botScheduledPosts).where(or(eq(botScheduledPosts.botId, target.id), inArray(botScheduledPosts.postId, batch)));
          await tx.delete(likes).where(inArray(likes.postId, batch));
          await tx.delete(comments).where(inArray(comments.postId, batch));
          await tx.delete(shares).where(inArray(shares.postId, batch));
          await tx.delete(notifications).where(inArray(notifications.postId, batch));
          await tx.delete(postMedia).where(inArray(postMedia.postId, batch));
          await tx.delete(posts).where(inArray(posts.id, batch));
        }
        await tx.delete(botScheduledPosts).where(eq(botScheduledPosts.botId, target.id));
        await tx.delete(likes).where(eq(likes.userId, target.id));
        await tx.delete(comments).where(eq(comments.authorId, target.id));
        await tx.delete(shares).where(eq(shares.userId, target.id));
        await tx.delete(notifications).where(or(eq(notifications.actorId, target.id), eq(notifications.recipientId, target.id)));
        await tx.delete(follows).where(or(eq(follows.followerId, target.id), eq(follows.followedId, target.id)));
        await tx.delete(directMessages).where(or(eq(directMessages.senderId, target.id), eq(directMessages.recipientId, target.id)));
        await tx.delete(mediaUploads).where(eq(mediaUploads.ownerId, target.id));
        await tx.delete(sessions).where(eq(sessions.userId, target.id));
        await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, target.id));
        await tx.delete(users).where(eq(users.id, target.id));
        return { username: target.username, postsRemoved: postIds.length };
      });
      return { success: true, ...result };
    }),
    moderation: adminProcedure.query(async () => {
      const db = await requireDb();
      const recentPosts = await db.select({ id: posts.id, content: posts.content, createdAt: posts.createdAt, likeCountTestValue: posts.likeCountTestValue, username: users.username, name: users.name, loginMethod: users.loginMethod }).from(posts).innerJoin(users, eq(posts.authorId, users.id)).where(eq(posts.status, "visible")).orderBy(desc(posts.createdAt)).limit(50);
      const recentComments = await db.select({ id: comments.id, content: comments.content, createdAt: comments.createdAt, postId: comments.postId, username: users.username, name: users.name, loginMethod: users.loginMethod }).from(comments).innerJoin(users, eq(comments.authorId, users.id)).where(eq(comments.status, "visible")).orderBy(desc(comments.createdAt)).limit(50);
      const likeCounts = recentPosts.length ? await db.select({ postId: likes.postId, value: count() }).from(likes).where(inArray(likes.postId, recentPosts.map(post => post.id))).groupBy(likes.postId) : [];
      return { posts: recentPosts.map(({ loginMethod, ...post }) => ({ ...post, isBot: loginMethod === DEMO_BOT_LOGIN_METHOD, realLikes: Number(likeCounts.find(item => item.postId === post.id)?.value ?? 0) })), comments: recentComments.map(({ loginMethod, ...comment }) => ({ ...comment, isBot: loginMethod === DEMO_BOT_LOGIN_METHOD })) };
    }),
    setSuspended: adminProcedure.input(z.object({ userId: z.number().int().positive(), suspended: z.boolean() })).mutation(async ({ ctx, input }) => {
      if (ctx.user.id === input.userId) throw new TRPCError({ code: "BAD_REQUEST", message: "Não é possível suspender sua própria conta." });
      const db = await requireDb();
      const [target] = await db.select({ email: users.email }).from(users).where(eq(users.id, input.userId)).limit(1);
      if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "Conta não encontrada." });
      enforceProtectedSupportAccount(ctx.user.email, target.email);
      await db.update(users).set({ status: input.suspended ? "suspended" : "active" }).where(eq(users.id, input.userId));
      if (input.suspended) await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, input.userId), isNull(sessions.revokedAt)));
      return { success: true };
    }),
    removeAdmin: adminProcedure.input(z.object({ userId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      if (ctx.user.id === input.userId) throw new TRPCError({ code: "BAD_REQUEST", message: "Não é possível remover seu próprio acesso administrativo." });
      const db = await requireDb();
      const target = await db.select({ id: users.id, openId: users.openId, email: users.email, role: users.role }).from(users).where(eq(users.id, input.userId)).limit(1);
      if (!target[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Conta não encontrada." });
      if ((Boolean(ENV.ownerOpenId) && target[0].openId === ENV.ownerOpenId) || target[0].email?.trim().toLowerCase() === PROTECTED_DEVELOPER_EMAIL) throw new TRPCError({ code: "FORBIDDEN", message: "O acesso administrativo do desenvolvedor do projeto é protegido." });
      if (target[0].role !== "admin") throw new TRPCError({ code: "BAD_REQUEST", message: "A conta não é administradora." });
      await db.update(users).set({ role: "user" }).where(eq(users.id, input.userId));
      return { success: true };
    }),
    setVerified: adminProcedure.input(z.object({ userId: z.number().int().positive(), verified: z.boolean() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const target = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, input.userId)).limit(1);
      if (!target[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Conta não encontrada." });
      enforceProtectedSupportAccount(ctx.user.email, target[0].email);
      await db.update(users).set({ isVerified: input.verified }).where(eq(users.id, input.userId));
      return { success: true, verified: input.verified };
    }),
    setFollowerCountTestValue: adminProcedure.input(z.object({ userId: z.number().int().positive(), followerCountTestValue: z.number().int().min(0).max(2_147_483_647).nullable() })).mutation(async ({ input }) => {
      const db = await requireDb();
      const target = await db.select({ id: users.id }).from(users).where(eq(users.id, input.userId)).limit(1);
      if (!target[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Conta não encontrada." });
      await db.update(users).set({ followerCountTestValue: input.followerCountTestValue }).where(eq(users.id, input.userId));
      return { success: true, followerCountTestValue: input.followerCountTestValue };
    }),
    setFollowingCountTestValue: adminProcedure.input(z.object({ userId: z.number().int().positive(), followingCountTestValue: z.number().int().min(0).max(2_147_483_647).nullable() })).mutation(async ({ input }) => {
      const db = await requireDb();
      const target = await db.select({ id: users.id }).from(users).where(eq(users.id, input.userId)).limit(1);
      if (!target[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Conta não encontrada." });
      await db.update(users).set({ followingCountTestValue: input.followingCountTestValue }).where(eq(users.id, input.userId));
      return { success: true, followingCountTestValue: input.followingCountTestValue };
    }),
    setLikeCountTestValue: adminProcedure.input(z.object({ postId: z.number().int().positive(), likeCountTestValue: z.number().int().min(0).max(2_147_483_647).nullable() })).mutation(async ({ input }) => {
      const db = await requireDb();
      const target = await db.select({ id: posts.id }).from(posts).where(and(eq(posts.id, input.postId), eq(posts.status, "visible"))).limit(1);
      if (!target[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Publicação não encontrada ou indisponível." });
      await db.update(posts).set({ likeCountTestValue: input.likeCountTestValue }).where(eq(posts.id, input.postId));
      return { success: true, likeCountTestValue: input.likeCountTestValue };
    }),
    removePost: adminProcedure.input(z.object({ postId: z.number().int().positive() })).mutation(async ({ input }) => {
      const db = await requireDb();
      await db.update(posts).set({ status: "removed" }).where(eq(posts.id, input.postId));
      return { success: true };
    }),
    moderateComment: adminProcedure.input(z.object({ commentId: z.number().int().positive(), action: z.enum(["hide", "remove", "restore"]) })).mutation(async ({ input }) => {
      const db = await requireDb();
      const status = input.action === "restore" ? "visible" : input.action === "hide" ? "hidden" : "removed";
      await db.update(comments).set({ status }).where(eq(comments.id, input.commentId));
      return { success: true };
    }),
  }),
});

export type AppRouter = typeof appRouter;
