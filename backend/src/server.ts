import { createApp } from "./app.ts";
import { readConfig } from "./config/env.ts";

const config = readConfig();
const server = createApp(config).listen(config.port, config.host, () => {
  console.log(`LibFlow 360 API listening on port ${config.port}`);
});
server.on("error", (error: NodeJS.ErrnoException) => {
  console.error(`LibFlow 360 API could not listen (${error.code ?? error.name}).`);
  process.exitCode = 1;
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => server.close());
}
