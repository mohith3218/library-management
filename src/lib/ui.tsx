import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, X, Inbox } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { institutionLogo } from "@/lib/branding";
import type { SettingsMap } from "@/lib/types";

export function Logo({ size = 40 }: { size?: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full bg-primary font-heading font-extrabold text-gold"
      style={{ width: size, height: size, fontSize: size * 0.38, boxShadow: "0 0 24px oklch(0.58 0.22 18 / 45%)" }}
    >
      {institutionLogo && !failed
        ? <img src={institutionLogo} alt="" className="h-full w-full rounded-full object-contain p-1" onError={() => setFailed(true)} />
        : "LF"}
    </div>
  );
}

export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

export function Spinner() {
  return <Loader2 className="h-4 w-4 animate-spin" />;
}

export function SkeletonList({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-xl bg-secondary" />
      ))}
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <div className="card-surface flex flex-col items-center gap-2 p-8 text-center text-sm text-muted-foreground">
      <Inbox className="h-8 w-8" />
      {text}
    </div>
  );
}

export function ErrorBox({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="card-surface p-6 text-center text-sm">
      <p className="text-destructive">{text}</p>
      {onRetry && (
        <button className="btn-secondary mt-3" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-background/80 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div className="card-surface max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-b-none p-5 sm:rounded-b-[var(--radius-xl)]" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button aria-label="Close" onClick={onClose} className="rounded-lg p-1 hover:bg-secondary">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ open, onClose, title, message, onConfirm, busy, danger = true, confirmText = "Confirm" }: {
  open: boolean; onClose: () => void; title: string; message: ReactNode; onConfirm: () => void; busy?: boolean; danger?: boolean; confirmText?: string;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="text-sm text-muted-foreground">{message}</div>
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className={danger ? "btn-primary" : "btn-primary"} onClick={onConfirm} disabled={busy}>
          {busy && <Spinner />} {confirmText}
        </button>
      </div>
    </Modal>
  );
}

export function FieldError({ msg }: { msg?: string | undefined }) {
  if (!msg) return null;
  return <p className="mt-1 text-xs text-destructive">{msg}</p>;
}

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

// Subscribe to postgres changes on several tables; returns the live state.
export function useRealtime(tables: string[], onChange: () => void, key: string) {
  const ref = useRef(onChange);
  ref.current = onChange;
  const [live, setLive] = useState(false);
  useEffect(() => {
    let ch = supabase.channel(`${key}-${Math.random().toString(36).slice(2)}`);
    for (const t of tables) {
      ch = ch.on("postgres_changes", { event: "*", schema: "public", table: t }, () => ref.current());
    }
    ch.subscribe((s) => setLive(s === "SUBSCRIBED"));
    return () => {
      void supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return live;
}

export async function loadSettings(): Promise<SettingsMap> {
  const { data, error } = await supabase.from("settings").select("key,value");
  if (error) throw error;
  const m: Record<string, number> = {};
  for (const r of data ?? []) m[r.key as string] = Number(r.value);
  return m as unknown as SettingsMap;
}

export const today = () => new Date().toISOString().slice(0, 10);
export const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");
export const rupee = (n: number) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
export const errText = (e: unknown) => (e && typeof e === "object" && "message" in e ? String((e as { message: string }).message) : "Something went wrong");
