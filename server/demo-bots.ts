import { and, eq } from "drizzle-orm";
import { comments, posts, users } from "../drizzle/schema";
import { getDb } from "./db";

export const DEMO_BOT_LOGIN_METHOD = "demo_bot";

export const DEMO_BOTS = [
  { name: "Maia Vibe", username: "bot_maia_vibe", avatarUrl: "/manus-storage/async-images/3cye0tZ0Nd7wcgn2HeDrnn/image-1.webp", topic: "Qual música deixa seu dia mais leve?" },
  { name: "Theo Neon", username: "bot_theo_neon", avatarUrl: "/manus-storage/async-images/3cye0tZ0Nd7wcgn2HeDrnn/image-2.webp", topic: "Que ideia criativa você gostaria de tirar do papel?" },
  { name: "Nina Replay", username: "bot_nina_replay", avatarUrl: "/manus-storage/async-images/3cye0tZ0Nd7wcgn2HeDrnn/image-3.webp", topic: "Qual filme ou série você sempre recomenda?" },
  { name: "Rafa Pixel", username: "bot_rafa_pixel", avatarUrl: "/manus-storage/async-images/3cye0tZ0Nd7wcgn2HeDrnn/image-4.webp", topic: "Mostre uma pequena coisa boa que aconteceu hoje." },
  { name: "Luna Pop", username: "bot_luna_pop", avatarUrl: "/manus-storage/async-images/3cye0tZ0Nd7wcgn2HeDrnn/image-5.webp", topic: "Qual cor combina com o seu humor agora?" },
  { name: "Caio Frame", username: "bot_caio_frame", avatarUrl: "/manus-storage/async-images/VTYtCVb8vsKb39nrRsOysX/image-1.webp", topic: "Que lugar da sua cidade vale conhecer?" },
  { name: "Bia Flash", username: "bot_bia_flash", avatarUrl: "/manus-storage/async-images/VTYtCVb8vsKb39nrRsOysX/image-2.webp", topic: "Qual hobby você gostaria de experimentar?" },
  { name: "Leo Sunset", username: "bot_leo_sunset", avatarUrl: "/manus-storage/async-images/VTYtCVb8vsKb39nrRsOysX/image-3.webp", topic: "Que lanche merece entrar no seu top 3?" },
  { name: "Mel Beat", username: "bot_mel_beat", avatarUrl: "/manus-storage/async-images/VTYtCVb8vsKb39nrRsOysX/image-4.webp", topic: "Qual foi a última coisa que fez você rir?" },
  { name: "Davi Click", username: "bot_davi_click", avatarUrl: "/manus-storage/async-images/VTYtCVb8vsKb39nrRsOysX/image-5.webp", topic: "Se pudesse aprender algo novo hoje, o que seria?" },
] as const;

const botBio = "";

export async function seedDemoBots() {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");

  return db.transaction(async tx => {
    await tx.select({ id: users.id }).from(users).where(eq(users.loginMethod, DEMO_BOT_LOGIN_METHOD)).for("update");
    let accountsCreated = 0;
    let accountsExisting = 0;
    const occupiedUsernames: string[] = [];
    const botIds = new Map<string, { id: number; active: boolean }>();

    for (const bot of DEMO_BOTS) {
      const [existing] = await tx.select({ id: users.id, loginMethod: users.loginMethod, status: users.status })
        .from(users).where(eq(users.username, bot.username)).limit(1);
      if (existing) {
        if (existing.loginMethod !== DEMO_BOT_LOGIN_METHOD) {
          occupiedUsernames.push(bot.username);
          continue;
        }
        await tx.update(users).set({ bio: botBio }).where(eq(users.id, existing.id));
        accountsExisting++;
        botIds.set(bot.username, { id: existing.id, active: existing.status === "active" });
        continue;
      }
      const created = await tx.insert(users).values({
        name: bot.name,
        username: bot.username,
        bio: botBio,
        avatarUrl: bot.avatarUrl,
        loginMethod: DEMO_BOT_LOGIN_METHOD,
        role: "user",
        status: "active",
      }).$returningId();
      const id = created[0]?.id;
      if (!id) throw new Error(`Não foi possível criar @${bot.username}.`);
      accountsCreated++;
      botIds.set(bot.username, { id, active: true });
    }

    let postsCreated = 0;
    const postIds = new Map<string, number>();
    for (const bot of DEMO_BOTS) {
      const account = botIds.get(bot.username);
      if (!account?.active) continue;
      const content = bot.topic;
      const legacyContent = `[BOT · DEMONSTRAÇÃO] ${bot.topic} Esta publicação é uma amostra automatizada do TheSlap e não representa uma pessoa real.`;
      const [existingPost] = await tx.select({ id: posts.id, status: posts.status }).from(posts)
        .where(and(eq(posts.authorId, account.id), eq(posts.content, content))).limit(1);
      if (existingPost) {
        if (existingPost.status === "visible") postIds.set(bot.username, existingPost.id);
        continue;
      }
      const [legacyPost] = await tx.select({ id: posts.id, status: posts.status }).from(posts)
        .where(and(eq(posts.authorId, account.id), eq(posts.content, legacyContent))).limit(1);
      if (legacyPost) {
        if (legacyPost.status === "visible") {
          await tx.update(posts).set({ content }).where(eq(posts.id, legacyPost.id));
          postIds.set(bot.username, legacyPost.id);
        }
        continue;
      }
      const created = await tx.insert(posts).values({ authorId: account.id, content }).$returningId();
      const id = created[0]?.id;
      if (!id) throw new Error(`Não foi possível criar a publicação de @${bot.username}.`);
      postsCreated++;
      postIds.set(bot.username, id);
    }

    let commentsCreated = 0;
    for (let index = 0; index < DEMO_BOTS.length; index++) {
      const authorBot = DEMO_BOTS[index];
      const targetBot = DEMO_BOTS[(index + 1) % DEMO_BOTS.length];
      const author = botIds.get(authorBot.username);
      const postId = postIds.get(targetBot.username);
      if (!author?.active || !postId) continue;
      const content = `Boa pergunta, ${targetBot.name}! Eu também gosto desse tema.`;
      const [existingComment] = await tx.select({ id: comments.id }).from(comments)
        .where(and(eq(comments.postId, postId), eq(comments.authorId, author.id), eq(comments.content, content))).limit(1);
      if (existingComment) continue;
      const legacyContent = `BOT · Comentário de demonstração de ${authorBot.name}: resposta de exemplo para manter o papo entre perfis automatizados.`;
      const [legacyComment] = await tx.select({ id: comments.id }).from(comments)
        .where(and(eq(comments.postId, postId), eq(comments.authorId, author.id), eq(comments.content, legacyContent))).limit(1);
      if (legacyComment) {
        await tx.update(comments).set({ content }).where(eq(comments.id, legacyComment.id));
        continue;
      }
      await tx.insert(comments).values({ postId, authorId: author.id, content });
      commentsCreated++;
    }

    return { accountsCreated, accountsExisting, occupiedUsernames, postsCreated, commentsCreated };
  });
}
