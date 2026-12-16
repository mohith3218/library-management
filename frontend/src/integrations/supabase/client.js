import { createClient } from "@supabase/supabase-js";
import { jwtMode } from "../jwt-auth";
// Public values (safe in browser code). The private service key stays server-only.
const url = import.meta.env["VITE_SUPABASE_URL"] || "https://gdordhswlxfjohibraao.supabase.co";
const key =
  import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdkb3JkaHN3bHhmam9oaWJyYWFvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTExNjc1ODYsImV4cCI6MjEwNjc0MzU4Nn0.O_UlUfagl7WaooDEN3CeZMwYHkX8QrfLilHW8K35SEI";
const createLegacy = () => createClient(url, key);
let legacyClient;
export function getSupabase() {
  if (jwtMode) throw new Error("Supabase is available only in rollback mode.");
  legacyClient ??= createLegacy();
  return legacyClient;
}
