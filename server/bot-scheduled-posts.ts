import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { Express, Request } from "express";
import { and, eq } from "drizzle-orm";
import { botAutomationJobs, botScheduledPosts, likes, posts, users } from "../drizzle/schema";
import { DEMO_BOTS, DEMO_BOT_LOGIN_METHOD } from "./demo-bots";
import { getDb } from "./db";
import { ENV } from "./_core/env";

export const BOT_AUTOMATION_NAME = "theslap-hourly-bot-posts";
export const BOT_AUTOMATION_CRON = "0 */5 * * * *";
export const BOT_AUTOMATION_PATH = "/api/scheduled/bot-posts";

const BOT_POST_PROMPTS = [
  "Que música combina com uma caminhada sem pressa?",
  "Qual cor você escolheria para um cenário futurista?",
  "Se pudesse inventar um feriado, o que ele celebraria?",
  "Que talento criativo você gostaria de aprender?",
  "Qual objeto comum merecia ganhar um design mais divertido?",
  "Que título você daria para a trilha sonora de hoje?",
  "Qual combinação de sabores parece estranha, mas funciona?",
  "Se uma nuvem tivesse formato de alguma coisa agora, qual seria?",
  "Que tema renderia uma ótima competição amistosa?",
  "Qual lugar da cidade ficaria melhor com mais cores?",
  "Que nome você daria a uma banda formada por robôs?",
  "Qual invenção pequena deixaria a rotina mais leve?",
  "Que filme combina com uma noite chuvosa?",
  "Qual animal seria o melhor apresentador de um programa?",
  "Que objeto você colocaria em um museu do futuro?",
  "Qual palavra deveria ser usada com mais frequência?",
  "Que som deveria tocar quando alguém termina uma tarefa difícil?",
  "Qual seria o melhor tema para uma festa sem motivo?",
  "Se uma playlist tivesse uma cor, qual seria a de hoje?",
  "Que invenção de ficção científica você gostaria de testar?",
  "Qual lanche merece uma versão de luxo?",
  "Que nome combina com um planeta feito de gelatina?",
  "Qual atividade fica melhor quando feita em equipe?",
  "Que cenário seria perfeito para uma história de mistério leve?",
  "Qual habilidade cotidiana merecia ter um botão de atalho?",
  "Que combinação de cores deixa qualquer desenho mais alegre?",
  "Qual personagem fictício escolheria a música de uma festa?",
  "Que sabor novo deveria existir em uma sorveteria?",
  "Qual seria o mascote ideal de uma escola de artes?",
  "Que objeto você transformaria em instrumento musical?",
  "Qual pergunta divertida deveria aparecer no começo de todo chat?",
  "Que tema deixaria uma noite de jogos ainda melhor?",
  "Se uma estrela pudesse deixar um recado, qual seria?",
  "Qual lugar merece uma placa dizendo ‘pare e admire’?",
  "Que nome você daria a uma máquina que cria ideias?",
  "Qual seria uma boa missão para uma equipe de exploradores?",
  "Que estilo visual combina com uma cidade do amanhã?",
  "Qual fruta seria a melhor protagonista de um desenho?",
  "Que pequena surpresa deixaria um dia comum mais interessante?",
  "Qual seria o melhor prêmio para uma competição de criatividade?",
] as const;

export type ScheduledBotSlot = { botIndex: number; slotKey: string; hourIndex: number };

type PlatformCronClaims = { appId?: unknown; openId?: unknown; exp?: unknown };

export function extractHeartbeatToken(cookieHeader?: string): string | null {
  if (!cookieHeader) return null;
  const value = cookieHeader.split(";").map(part => part.trim()).find(part => part.startsWith("app_session_id="))?.slice("app_session_id=".length);
  if (!value) return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export function verifyHeartbeatToken(token: string, secret: string, projectId: string, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  const parts = token.split(".");
  if (parts.length !== 3 || !secret || !projectId) return false;
  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as { alg?: unknown };
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as PlatformCronClaims;
    if (header.alg !== "HS256" || claims.appId !== projectId) return false;
    if (typeof claims.openId !== "string" || !claims.openId.startsWith("cron_")) return false;
    if (typeof claims.exp !== "number" || claims.exp <= nowSeconds) return false;
    const expected = createHmac("sha256", secret).update(`${parts[0]}.${parts[1]}`).digest();
    const received = Buffer.from(parts[2], "base64url");
    return received.length === expected.length && timingSafeEqual(received, expected);
  } catch {
    return false;
  }
}

export function getScheduledBotSlot(at: Date): ScheduledBotSlot | null {
  const minute = at.getUTCMinutes();
  const botIndex = Math.floor(minute / 5);
  if (botIndex < 0 || botIndex >= DEMO_BOTS.length) return null;
  const slotMinute = botIndex * 5;
  const slotTime = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate(), at.getUTCHours(), slotMinute));
  return {
    botIndex,
    slotKey: `${slotTime.toISOString().slice(0, 16)}Z`,
    hourIndex: Math.floor(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate(), at.getUTCHours()) / 3_600_000),
  };
}

export function selectBotLikerIds(botIds: number[], authorId: number): number[] {
  const candidates = [...new Set(botIds.filter(id => id !== authorId))];
  for (let index = candidates.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [candidates[index], candidates[other]] = [candidates[other], candidates[index]];
  }
  return candidates.length ? candidates.slice(0, randomInt(1, candidates.length + 1)) : [];
}

function makePostContent(slot: ScheduledBotSlot): string {
  const botOffset = (slot.botIndex * 3) % BOT_POST_PROMPTS.length;
  const promptIndex = (slot.hourIndex + botOffset) % BOT_POST_PROMPTS.length;
  return BOT_POST_PROMPTS[promptIndex];
}

async function resolveTaskUid(token: string): Promise<string | null> {
  if (!ENV.oAuthServerUrl || !ENV.appId) return null;
  let response: Response;
  try {
    response = await fetch(`${ENV.oAuthServerUrl.replace(/\/$/, "")}/webdev.v1.WebDevAuthPublicService/GetUserInfoWithJwt`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jwt_token: token, project_id: ENV.appId }),
    });
  } catch {
    throw new Error("Heartbeat identity service is unavailable.");
  }
  if (!response.ok) throw new Error(`Heartbeat identity lookup failed (${response.status}).`);
  const result = await response.json() as { taskUid?: unknown };
  return typeof result.taskUid === "string" ? result.taskUid : null;
}

async function createScheduledPost(slot: ScheduledBotSlot): Promise<{ postId: number; likes: number } | null> {
  const bot = DEMO_BOTS[slot.botIndex];
  const db = await getDb();
  if (!db) throw new Error("Database unavailable.");
  const content = makePostContent(slot);
  let lockedBotId: number | null = null;
  try {
    return await db.transaction(async tx => {
      const botUsers = await tx.select({ id: users.id, username: users.username, status: users.status })
        .from(users).where(eq(users.loginMethod, DEMO_BOT_LOGIN_METHOD)).for("update");
      const author = botUsers.find(person => person.username === bot.username && person.status === "active");
      if (!author) return null;
      lockedBotId = author.id;
      const [existingRun] = await tx.select({ postId: botScheduledPosts.postId, likeCount: botScheduledPosts.likeCount })
        .from(botScheduledPosts)
        .where(and(eq(botScheduledPosts.botId, author.id), eq(botScheduledPosts.slotKey, slot.slotKey)))
        .limit(1);
      if (existingRun) return { postId: existingRun.postId, likes: existingRun.likeCount };

      const likerIds = selectBotLikerIds(botUsers.filter(person => person.status === "active").map(person => person.id), author.id);
      const created = await tx.insert(posts).values({ authorId: author.id, content, status: "visible", likeCountTestValue: null }).$returningId();
      const postId = created[0]?.id;
      if (!postId) throw new Error("Scheduled bot post could not be created.");
      if (likerIds.length) await tx.insert(likes).values(likerIds.map(userId => ({ userId, postId })));
      await tx.insert(botScheduledPosts).values({ botId: author.id, slotKey: slot.slotKey, postId, likeCount: likerIds.length });
      return { postId, likes: likerIds.length };
    });
  } catch (error) {
    if (lockedBotId !== null) {
      const [committedRun] = await db.select({ postId: botScheduledPosts.postId, likeCount: botScheduledPosts.likeCount })
        .from(botScheduledPosts)
        .where(and(eq(botScheduledPosts.botId, lockedBotId), eq(botScheduledPosts.slotKey, slot.slotKey)))
        .limit(1);
      if (committedRun) return { postId: committedRun.postId, likes: committedRun.likeCount };
    }
    throw error;
  }
}

export function registerBotScheduleRoute(app: Express): void {
  app.post(BOT_AUTOMATION_PATH, async (req: Request, res) => {
    const token = extractHeartbeatToken(req.headers.cookie);
    if (!token || !verifyHeartbeatToken(token, ENV.cookieSecret, ENV.appId)) {
      res.status(401).json({ error: "Invalid scheduled callback credentials." });
      return;
    }

    try {
      const taskUid = await resolveTaskUid(token);
      if (!taskUid) {
        res.status(403).json({ error: "Scheduled task identity was not resolved." });
        return;
      }
      const db = await getDb();
      if (!db) throw new Error("Database unavailable.");
      const [job] = await db.select({ id: botAutomationJobs.id })
        .from(botAutomationJobs)
        .where(and(eq(botAutomationJobs.name, BOT_AUTOMATION_NAME), eq(botAutomationJobs.taskUid, taskUid), eq(botAutomationJobs.enabled, true)))
        .limit(1);
      if (!job) {
        res.status(403).json({ error: "Scheduled job is not registered for this project." });
        return;
      }
      const slot = getScheduledBotSlot(new Date());
      if (!slot) {
        res.json({ ok: true, published: false, reason: "No bot is assigned to this five-minute slot." });
        return;
      }
      const result = await createScheduledPost(slot);
      res.json({ ok: true, published: Boolean(result), postId: result?.postId ?? null, likes: result?.likes ?? 0, slotKey: slot.slotKey });
    } catch (error) {
      console.error("Scheduled bot publication failed:", error instanceof Error ? error.message : "Unknown error");
      res.status(500).json({ error: "Scheduled bot publication failed." });
    }
  });
}
