import { createClient } from "@supabase/supabase-js";

// Public values (safe in browser code). The private service key stays server-only.
const url = (import.meta.env["VITE_SUPABASE_URL"] as string | undefined) || "https://gdordhswlxfjohibraao.supabase.co";
const key = (import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined) || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdkb3JkaHN3bHhmam9oaWJyYWFvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTExNjc1ODYsImV4cCI6MjEwNjc0MzU4Nn0.O_UlUfagl7WaooDEN3CeZMwYHkX8QrfLilHW8K35SEI";

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true },
});
