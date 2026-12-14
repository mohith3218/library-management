import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, normalizePath } from "vite";
import { API_PREFIX } from "./shared/account-api";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ["LIBFLOW_API_PROXY_TARGET", "PORT"]);
  const proxy = {
    [`^${API_PREFIX}(?:/|$)`]: {
      target: env.LIBFLOW_API_PROXY_TARGET || `http://127.0.0.1:${env.PORT || "8787"}`,
    },
  };
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    },
    server: {
      proxy,
      fs: {
        deny: [
          ".env",
          ".env.*",
          "*.{crt,pem,key,p12,pfx,cer,der}",
          ".npmrc",
          ".yarnrc.yml",
          "**/.git/**",
          normalizePath(fileURLToPath(new URL("./backend", import.meta.url))) + "/**",
        ],
      },
    },
    preview: { proxy },
  };
});
