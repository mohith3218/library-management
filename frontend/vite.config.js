import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, normalizePath } from "vite";
import { API_PREFIX } from "../shared/account-api.js";
import { SOCKET_PATH } from "../shared/realtime.js";
export default defineConfig(({ mode }) => {
  const root = fileURLToPath(new URL(".", import.meta.url));
  const env = loadEnv(mode, root, ["LIBFLOW_API_PROXY_TARGET"]);
  const target = env.LIBFLOW_API_PROXY_TARGET || `http://127.0.0.1:${process.env.PORT || "8787"}`;
  const proxy = {
    [`^${API_PREFIX}(?:/|$)`]: {
      target,
    },
    [SOCKET_PATH]: { target, ws: true },
  };
  return {
    root,
    plugins: [react(), tailwindcss()],
    resolve: { alias: [{ find: "@", replacement: fileURLToPath(new URL("./src", import.meta.url)) }] },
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
          normalizePath(fileURLToPath(new URL("../backend", import.meta.url))) + "/**",
        ],
      },
    },
    preview: { proxy },
  };
});
