import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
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
const authConfig = jwtConfig();
const database = await openMongo(mongoConfig(process.env.MONGODB_URI, process.env.MONGODB_DB_NAME));
let auth;
let coverStorage;
try {
  await prepareMongo(database);
  coverStorage = createCoverStorage(database.models);
  auth = await jwtService(database, await jwtModels(database.db), authConfig);
  if (authConfig.chiefEnrollment) {
    const result = await auth.bootstrapChief(authConfig.chiefEnrollment);
    console.log(`Initial Chief Librarian enrollment: ${result}.`);
  }
} catch {
  await database.db.close();
  throw new Error("Application database initialization failed.");
}

const router = jwtRoutes(database, auth, authConfig);
router.use("/library", libraryRoutes(database, auth, authConfig, coverStorage));
const webRoot = fileURLToPath(new URL("../../frontend/dist/", import.meta.url));
const app = createApiApp(
  {
    ...config,
    allowedOrigins: new Set([authConfig.origin, ...config.allowedOrigins]),
  },
  router,
  {
    isReady: () => database.db.readyState === 1,
    ...(existsSync(fileURLToPath(new URL("../../frontend/dist/index.html", import.meta.url))) && {
      webRoot,
    }),
  },
);
const server = createServer(app);
const realtime = attachLibrarySocket(server, database, auth, authConfig);
let stopJobs;
let closing;
server.listen(config.port, config.host, () => {
  console.log(`LibFlow 360 server listening on ${config.host}:${config.port}`);
  console.log(
    coverStorage.mode === "cloudinary"
      ? "Book cover storage uses Cloudinary."
      : "Book covers use the application MongoDB database.",
  );
  stopJobs = startLibraryJobs(database, authConfig.sendMail, coverStorage);
});

function closeServices() {
  closing ??= (async () => {
    await stopJobs?.();
    await realtime.close();
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await database.db.close();
  })();
  return closing;
}

server.on("error", (error) => {
  console.error(`LibFlow 360 server could not listen (${error.code ?? error.name}).`);
  process.exitCode = 1;
  void closeServices().catch(() => {
    console.error("LibFlow 360 server shutdown did not complete cleanly.");
  });
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    void closeServices().catch(() => {
      console.error("LibFlow 360 server shutdown did not complete cleanly.");
      process.exitCode = 1;
    });
  });
}
