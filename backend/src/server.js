import { createServer } from "node:http";
import { createApiApp } from "./app-base.js";
import { readConfig } from "./config/env.js";
import { jwtConfig } from "./auth/jwt-config.js";
import { jwtModels } from "./auth/jwt-models.js";
import { jwtService } from "./auth/jwt-service.js";
import { mongoConfig, openMongo, prepareMongo } from "./config/mongo.js";
import { jwtRoutes } from "./routes/jwt-routes.js";
import { libraryRoutes } from "./routes/library-routes.js";
import { attachLibrarySocket } from "./realtime/socket-server.js";
import { createCoverStorage } from "./services/cover-storage.js";
import { startLibraryJobs } from "./jobs/library-scheduler.js";
const config = readConfig();
const mode = process.env.LIBFLOW_AUTH_MODE || "supabase";
if (!["supabase", "jwt"].includes(mode)) throw new Error("Choose a supported authentication mode.");
const authConfig = mode === "jwt" ? jwtConfig() : undefined;
const database = authConfig
  ? await openMongo(mongoConfig(process.env.MONGODB_URI, process.env.MONGODB_DB_NAME))
  : undefined;
let app;
let auth;
let coverStorage;
let stopJobs;
try {
  if (database && authConfig) {
    await prepareMongo(database);
    coverStorage = createCoverStorage(database.models);
    auth = await jwtService(database, await jwtModels(database.db), authConfig);
    const router = jwtRoutes(database, auth, authConfig);
    router.use("/library", libraryRoutes(database, auth, authConfig, coverStorage));
    app = createApiApp({ ...config, allowedOrigins: new Set([authConfig.origin]) }, router);
  } else {
    const { createApp } = await import("./app.js");
    app = createApp(config);
  }
} catch {
  await database?.db.close();
  throw new Error("Authentication database initialization failed.");
}
const server = createServer(app);
const realtime =
  database && auth ? attachLibrarySocket(server, database, auth, authConfig) : undefined;
server.listen(config.port, config.host, () => {
  console.log(`LibFlow 360 API listening on port ${config.port}`);
  if (database) {
    console.log(
      coverStorage.mode === "cloudinary"
        ? "Book cover storage uses Cloudinary."
        : "Cloudinary is unconfigured. Book covers use the application MongoDB database.",
    );
    stopJobs = startLibraryJobs(database, authConfig.sendMail, coverStorage);
  }
});
const closeServices = () =>
  Promise.all([realtime?.close(), stopJobs?.()]).finally(() => database?.db.close());
server.on("error", (error) => {
  console.error(`LibFlow 360 API could not listen (${error.code ?? error.name}).`);
  process.exitCode = 1;
  void closeServices();
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    if (realtime) void closeServices();
    else server.close();
  });
}
