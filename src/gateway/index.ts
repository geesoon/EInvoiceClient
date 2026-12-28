import { encodeEncryptionKey } from "./vault.js";
import { loadConfig } from "./config.js";
import { openDatabase } from "./database.js";
import { buildApp } from "./app.js";
import { DatabaseSync } from "node:sqlite";
import { DurableWorker } from "./jobWorker.js";
import { createSubmissionPipeline } from "./submissionPipeline.js";
import cron from "node-cron";
import { runConsolidation } from "./consolidation.js";
let database: DatabaseSync | undefined;
try {
  const config = loadConfig();
  encodeEncryptionKey(config.encryptionKey);
  database = openDatabase(config.databaseUrl);
  const app = await buildApp(config, database);
  const worker = new DurableWorker(database, createSubmissionPipeline(config, database));
  worker.start();
  const consolidationTask = cron.schedule(config.consolidationCron, () => {
    const now = new Date();
    const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const period = `${previousMonth.getFullYear()}-${String(previousMonth.getMonth() + 1).padStart(2, "0")}`;
    try {
      runConsolidation(database!, period);
    } catch (error) {
      console.error("Scheduled consolidation failed", error);
    }
  });


  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, async () => {
      worker.stop();
      consolidationTask.stop();
      await app.close();
      database?.close();
      process.exit(0);
    });
  }

  app.listen({ host: config.host, port: config.port }).catch((error) => {
    app.log.error(error);
    database?.close();
    process.exit(1);
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  database?.close();
  process.exit(1);
}
