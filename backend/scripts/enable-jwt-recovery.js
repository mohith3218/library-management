import { jwtModels } from "../src/auth/jwt-models.js";
import { mongoConfig, openMongo } from "../src/config/mongo.js";
import { uuidPattern } from "../src/models/library-values.js";
async function enable() {
  const [id, confirmation] = process.argv.slice(2);
  if (
    process.env.LIBFLOW_AUTH_MODE !== "jwt" ||
    !id ||
    !uuidPattern.test(id) ||
    confirmation !== "--verified-email-and-authorized-staging"
  ) {
    throw new Error("JWT staging, a user UUID and verified email authorization are required.");
  }
  const database = await openMongo(
    mongoConfig(process.env.MONGODB_URI, process.env.MONGODB_DB_NAME),
  );
  try {
    const auth = await jwtModels(database.db);
    const enabled = await database.db.transaction(async (session) => {
      if (
        !(await database.models.users
          .exists({ _id: id, status: { $in: ["active", "pending"] } })
          .session(session))
      ) {
        return false;
      }
      await auth.credentials.updateOne(
        { _id: id },
        {
          $setOnInsert: { hash: null, verified: false, version: 0 },
        },
        { upsert: true, session },
      );
      return true;
    });
    if (!enabled) throw new Error("Account unavailable.");
    console.log("The authorized staging account can now request recovery.");
  } finally {
    await database.db.close();
  }
}
enable().catch(() => {
  console.error("Could not enable recovery for the authorized staging account.");
  process.exitCode = 1;
});
