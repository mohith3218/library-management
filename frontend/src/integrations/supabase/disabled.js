export function getSupabase() {
  throw new Error("Supabase is available only in rollback mode.");
}

export const watchLegacyChanges = getSupabase;
