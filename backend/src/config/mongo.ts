import mongoose from "mongoose";
import { numericCollections } from "../models/library-values.ts";
import { registerMongoModels } from "../models/mongo-models.ts";

export type MongoConfig = { uri: string; dbName: string };

export function mongoConfig(uri: string | undefined, dbName: string | undefined): MongoConfig {
  if (!uri || !/^mongodb(?:\+srv)?:\/\//.test(uri)) {
    throw new Error("Configure a MongoDB connection URI in the server environment.");
  }
  if (
    !dbName ||
    !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/.test(dbName) ||
    ["admin", "config", "local"].includes(dbName.toLowerCase())
  ) {
    throw new Error("Configure an explicit application database name.");
  }
  return { uri, dbName };
}

export async function openMongo(config: MongoConfig) {
  const db = mongoose.createConnection(config.uri, {
    dbName: config.dbName,
    serverSelectionTimeoutMS: 8000,
    maxPoolSize: 15,
    bufferCommands: false,
    autoCreate: false,
    autoIndex: false,
  });
  try {
    await db.asPromise();
    const hello = await db.db!.admin().command({ hello: 1 });
    if (!hello.setName && hello.msg !== "isdbgrid") {
      throw new Error(
        "Connect to a replica set or sharded MongoDB deployment to use transactions.",
      );
    }
  } catch (error) {
    await db.close().catch(() => undefined);
    if (error instanceof Error && error.message.startsWith("Connect to a replica set")) throw error;
    throw new Error("Could not connect to the configured MongoDB deployment.");
  }
  return { db, models: registerMongoModels(db) };
}

export type MongoDatabase = Awaited<ReturnType<typeof openMongo>>;

export async function prepareMongo({ models }: MongoDatabase) {
  for (const model of Object.values(models)) {
    await model.createCollection();
    await model.createIndexes();
  }
  for (const name of numericCollections) {
    await models.counters.updateOne(
      { _id: name },
      { $setOnInsert: { value: 0 } },
      { upsert: true },
    );
  }
}
