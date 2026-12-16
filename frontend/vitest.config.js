import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
export default defineConfig({
  root: fileURLToPath(new URL("..", import.meta.url)),
  plugins: [react()],
  test: {
    environment: "jsdom",
    testTimeout: 15_000,
    globals: true,
    setupFiles: ["./frontend/src/test/setup.js"],
    include: ["frontend/src/**/*.{test,spec}.{js,jsx}", "backend/tests/*.test.js"],
  },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
});
