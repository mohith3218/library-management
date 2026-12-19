import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  test: {
    include: ["tests/mongo/*.test.js"],
    environment: "node",
    maxWorkers: 1,
    testTimeout: 120000,
    hookTimeout: 180000,
    env: {
      MONGOMS_DOWNLOAD_DIR:
        process.env.MONGOMS_DOWNLOAD_DIR ??
        fileURLToPath(new URL("../.mongodb-binaries", import.meta.url)),
    },
  },
});
