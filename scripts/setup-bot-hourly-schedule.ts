import { eq } from "drizzle-orm";
import { botAutomationJobs } from "../drizzle/schema";
import { createHeartbeatJob, listHeartbeatJobs, updateHeartbeatJob } from "../server/_core/heartbeat";
import { getDb } from "../server/db";
import { BOT_AUTOMATION_CRON, BOT_AUTOMATION_NAME, BOT_AUTOMATION_PATH } from "../server/bot-scheduled-posts";

const description = "Publica uma conta BOT em cada faixa de cinco minutos, do minuto 00 ao 45 UTC. Cada bot publica uma vez por hora e recebe 1–9 curtidas de outros bots.";

async function main() {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  try {
    const [saved] = await db.select({ taskUid: botAutomationJobs.taskUid, enabled: botAutomationJobs.enabled })
      .from(botAutomationJobs).where(eq(botAutomationJobs.name, BOT_AUTOMATION_NAME)).limit(1);
    const listed = await listHeartbeatJobs("", { pageSize: 200 });
    const existingJob = (listed.jobs ?? []).find(job => job.name === BOT_AUTOMATION_NAME);

    if (saved && !existingJob) {
      throw new Error("O taskUid está salvo, mas o Heartbeat não encontrou a tarefa. Verifique-a no Dashboard antes de criar outra.");
    }
    if (saved && existingJob && existingJob.taskUid !== saved.taskUid) {
      throw new Error("A tarefa encontrada tem taskUid diferente do registro local; interrompendo para evitar duplicação.");
    }

    let taskUid: string;
    if (existingJob) {
      taskUid = existingJob.taskUid;
      const hasUnexpectedPayload = Boolean(existingJob.callbackPayload && existingJob.callbackPayload !== "{}");
      if (!existingJob.isEnable || existingJob.cronExpression !== BOT_AUTOMATION_CRON || existingJob.callbackPath !== BOT_AUTOMATION_PATH || existingJob.callbackMethod !== "POST" || hasUnexpectedPayload || existingJob.description !== description) {
        await updateHeartbeatJob(taskUid, {
          cron: BOT_AUTOMATION_CRON,
          path: BOT_AUTOMATION_PATH,
          method: "POST",
          payload: {},
          description,
          enable: true,
        }, "");
      }
    } else {
      const created = await createHeartbeatJob({
        name: BOT_AUTOMATION_NAME,
        cron: BOT_AUTOMATION_CRON,
        path: BOT_AUTOMATION_PATH,
        method: "POST",
        payload: {},
        description,
      }, "");
      taskUid = created.taskUid;
    }

    await db.insert(botAutomationJobs).values({ name: BOT_AUTOMATION_NAME, taskUid, enabled: true })
      .onDuplicateKeyUpdate({ set: { taskUid, enabled: true } });
    console.log(JSON.stringify({ name: BOT_AUTOMATION_NAME, taskUid, cron: BOT_AUTOMATION_CRON, path: BOT_AUTOMATION_PATH, enabled: true }));
  } finally {
    await db.$client.end();
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Falha ao configurar o agendamento.");
  process.exitCode = 1;
});
