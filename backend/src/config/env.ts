export type SupabaseConfig = {
  url: string | undefined;
  serviceRoleKey: string | undefined;
  publishableKey: string | undefined;
};

export type BackendConfig = {
  host: string;
  port: number;
  allowedOrigins: ReadonlySet<string>;
  trustedProxyHops: number;
  supabase: SupabaseConfig;
};

function httpUrl(value: string, setting: string) {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
      throw new Error();
    }
    return url;
  } catch {
    throw new Error(`${setting} must be an HTTP or HTTPS URL.`);
  }
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): BackendConfig {
  const port = Number(env.PORT || "8787");
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be an integer from 1 to 65535.");
  }
  const trustedProxyHops = Number(env.LIBFLOW_TRUST_PROXY_HOPS || "0");
  if (!Number.isInteger(trustedProxyHops) || trustedProxyHops < 0 || trustedProxyHops > 8) {
    throw new Error("LIBFLOW_TRUST_PROXY_HOPS must be an integer from 0 to 8.");
  }
  const originSettings = [
    env.LIBFLOW_APP_ORIGIN,
    ...(env.LIBFLOW_ALLOWED_ORIGINS ?? "").split(","),
  ];
  const allowedOrigins = new Set(
    originSettings.flatMap((value) => {
      if (!value?.trim()) return [];
      const url = httpUrl(value.trim(), "Allowed origin");
      if (url.pathname !== "/" || url.search || url.hash)
        throw new Error("Use origins without URL paths.");
      return [url.origin];
    }),
  );
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL)?.trim();
  if (url) httpUrl(url, "SUPABASE_URL");
  return {
    host: env.LIBFLOW_API_HOST?.trim() || env.LEGACY_API_HOST?.trim() || "127.0.0.1",
    port,
    allowedOrigins,
    trustedProxyHops,
    supabase: {
      url,
      serviceRoleKey: env.LIBFLOW_SERVICE_ROLE_KEY?.trim(),
      publishableKey: (env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY)?.trim(),
    },
  };
}
