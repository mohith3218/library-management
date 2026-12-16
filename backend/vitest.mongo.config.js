import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  test: {
    include: ["tests/mongo/*.test.js"],
    environment: "node",
    testTimeout: 20000,
    hookTimeout: 60000,
  },
});
