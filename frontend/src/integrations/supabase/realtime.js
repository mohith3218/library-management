import { getSupabase } from "./client";

export function watchLegacyChanges(tables, key, onChange, onStatus) {
  const supabase = getSupabase();
  let channel = supabase.channel(`${key}-${Math.random().toString(36).slice(2)}`);
  for (const table of tables) {
    channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, onChange);
  }
  channel.subscribe((status) => onStatus(status === "SUBSCRIBED"));
  return () => {
    void supabase.removeChannel(channel);
  };
}
