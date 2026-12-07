import { getDb } from "../server/db";
import { seedDemoBots } from "../server/demo-bots";

async function main() {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  try {
    const result = await seedDemoBots();
    console.log(JSON.stringify(result));
  } finally {
    await db.$client.end();
  }
}

main().catch(error => {
  console.error("Falha ao criar bots de demonstração:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
