import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, normalizePath } from "vite";
import { API_PREFIX } from "../shared/account-api.js";
import { SOCKET_PATH } from "../shared/realtime.js";
export default defineConfig(({ mode }) => {
  const root = fileURLToPath(new URL(".", import.meta.url));
  const env = loadEnv(mode, root, ["LIBFLOW_API_PROXY_TARGET", "VITE_AUTH_MODE"]);
  const rollbackOnly =
    env.VITE_AUTH_MODE === "jwt"
      ? ["client", "realtime"].map((module) => ({
          find: "@/integrations/supabase/" + module,
          replacement: fileURLToPath(
            new URL("./src/integrations/supabase/disabled.js", import.meta.url),
          ),
        }))
      : [];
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
    resolve: {
      alias: [
        ...rollbackOnly,
        { find: "@", replacement: fileURLToPath(new URL("./src", import.meta.url)) },
      ],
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
          normalizePath(fileURLToPath(new URL("../backend", import.meta.url))) + "/**",
        ],
      },
    },
    preview: { proxy },
  };
});
