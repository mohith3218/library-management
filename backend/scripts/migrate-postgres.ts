import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import { mongoConfig, openMongo, prepareMongo } from "../src/config/mongo.ts";
import {
  applyPostgresSnapshot,
  planPostgresSnapshot,
  SnapshotError,
} from "../src/migration/postgres-snapshot.ts";
import { registerMongoModels } from "../src/models/mongo-models.ts";

async function run() {
  const [file, action = "--dry-run", ...extra] = process.argv.slice(2);
  if (!file || extra.length || !["--dry-run", "--apply"].includes(action)) {
    throw new SnapshotError("Usage: mongo:migrate <authorized-export.json> [--dry-run | --apply]");
  }
  const bytes = await readFile(file).catch(() => {
    throw new SnapshotError("Could not read the authorized export file.");
  });
  const detached = mongoose.createConnection();
  const plan = planPostgresSnapshot(bytes, registerMongoModels(detached));
  await plan.validate();
  if (action === "--dry-run") {
    console.log(
      JSON.stringify(
        { mode: "dry-run", sourceCounts: plan.sourceCounts, targetCounts: plan.targetCounts },
        null,
        2,
      ),
    );
    return;
  }

  const target = mongoConfig(
    process.env.MONGODB_MIGRATION_URI,
    process.env.MONGODB_MIGRATION_DB_NAME,
  );
  if (target.dbName.toLowerCase() === process.env.MONGODB_DB_NAME?.toLowerCase()) {
    throw new SnapshotError("Use a staging database distinct from the application database.");
  }
  const mongo = await openMongo(target);
  try {
    await prepareMongo(mongo);
    const result = await applyPostgresSnapshot(mongo, plan);
    console.log(
      JSON.stringify({ mode: "apply", sourceCounts: plan.sourceCounts, ...result }, null, 2),
    );
  } finally {
    await mongo.db.close();
  }
}

try {
  await run();
} catch (error) {
  console.error(
    error instanceof SnapshotError
      ? error.message
      : "Migration stopped. Check the staging configuration, indexes, and database availability.",
  );
  process.exitCode = 1;
}
