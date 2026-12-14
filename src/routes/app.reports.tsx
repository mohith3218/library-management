import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { AuditLog, VTransaction } from "@/lib/types";
import { Empty, PageHeader, SkeletonList, Spinner, fmtDate, rupee } from "@/lib/ui";

export default function Reports() {
  const [tab, setTab] = useState<"log" | "overdue">("log");
  const [log, setLog] = useState<AuditLog[] | null>(null);
  const [overdue, setOverdue] = useState<VTransaction[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void supabase.from("audit_log").select("*").order("created_at", { ascending: false }).limit(200).then(({ data }) => setLog((data ?? []) as AuditLog[]));
    void supabase.from("v_transactions").select("*").eq("status", "issued").eq("is_overdue", true).order("due_date").then(({ data }) => setOverdue((data ?? []) as VTransaction[]));
  }, []);

  async function backup() {
    setBusy(true);
    try {
      const [books, members, transactions, fines, settings, announcements] = await Promise.all([
        supabase.from("books").select("*"),
        supabase.from("profiles").select("name,email,phone,roll_number,department"),
        supabase.from("transactions").select("*"),
        supabase.from("fines").select("*"),
        supabase.from("settings").select("*"),
        supabase.from("announcements").select("*"),
      ]);
      const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), books: books.data, members: members.data, transactions: transactions.data, fines: fines.data, settings: settings.data, announcements: announcements.data }, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = `libflow-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
      URL.revokeObjectURL(a.href);
      toast.success("Backup downloaded");
    } catch { toast.error("Backup failed"); }
    setBusy(false);
  }

  return (
    <>
      <PageHeader title="Reports" right={<button className="btn-primary" onClick={backup} disabled={busy}>{busy ? <Spinner /> : <Download className="h-4 w-4" />} Full backup (JSON)</button>} />
      <div className="mb-4 flex gap-2">
        <button className={tab === "log" ? "btn-primary" : "btn-secondary"} onClick={() => setTab("log")}>Activity log</button>
        <button className={tab === "overdue" ? "btn-primary" : "btn-secondary"} onClick={() => setTab("overdue")}>Overdue</button>
      </div>
      {tab === "log" ? (!log ? <SkeletonList /> : !log.length ? <Empty text="No activity yet" /> : (
        <div className="space-y-2">{log.map((l) => (
          <div key={l.id} className="card-surface p-3 text-sm">
            <div className="flex justify-between gap-2"><span className="font-medium">{l.action}</span><span className="text-xs text-muted-foreground">{fmtDate(l.created_at)}</span></div>
            {l.details && <p className="mt-1 text-xs text-muted-foreground">{l.details}</p>}
          </div>
        ))}</div>
      )) : (!overdue ? <SkeletonList /> : !overdue.length ? <Empty text="Nothing overdue" /> : (
        <div className="space-y-2">{overdue.map((t) => (
          <div key={t.id} className="card-surface flex flex-wrap justify-between gap-2 p-3 text-sm">
            <div><p className="font-medium">{t.member_name} <span className="text-xs text-muted-foreground">{t.roll_number ?? ""}</span></p><p className="text-xs text-muted-foreground">{t.book_title} · due {fmtDate(t.due_date)}</p></div>
            <div className="text-right text-xs"><p className="text-primary">{t.late_days}d · {rupee(t.fine_amount)}</p>{t.member_phone && <a href={`tel:${t.member_phone}`} className="text-gold">{t.member_phone}</a>}</div>
          </div>
        ))}</div>
      ))}
    </>
  );
}
