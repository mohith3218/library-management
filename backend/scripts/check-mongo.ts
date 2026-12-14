import { mongoConfig, openMongo } from "../src/config/mongo.ts";

try {
  const mongo = await openMongo(mongoConfig(process.env.MONGODB_URI, process.env.MONGODB_DB_NAME));
  try {
    await mongo.db.db!.command({ ping: 1 });
    console.log("MongoDB connection, replica set or cluster topology, and ping verified.");
  } finally {
    await mongo.db.close();
  }
} catch {
  console.error(
    "MongoDB check failed. Verify the server-only settings, network access and transaction topology.",
  );
  process.exitCode = 1;
}
