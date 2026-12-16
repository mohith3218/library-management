import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { getSupabase } from "@/integrations/supabase/client";
import { jwtMode } from "@/integrations/jwt-auth";
import { apiResult, libraryApi } from "@/integrations/library-api";
import { useAuth } from "@/lib/auth-context";
import { Empty, PageHeader, SkeletonList, Spinner, fmtDate, rupee, useRealtime } from "@/lib/ui";
export default function Reports() {
  const { role } = useAuth();
  const [tab, setTab] = useState("log");
  const [log, setLog] = useState(null);
  const [overdue, setOverdue] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    if (jwtMode) {
      void apiResult(libraryApi.activity()).then(({ data, error }) => {
        if (error) toast.error(error.message);
        setLog(data ?? []);
      });
      void apiResult(libraryApi.activeLoans("", true)).then(({ data, error }) => {
        if (error) toast.error(error.message);
        setOverdue(data ?? []);
      });
      return;
    }
    void getSupabase()
      .from("audit_log")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200)
      .then(({ data }) => setLog(data ?? []));
    void getSupabase()
      .from("v_transactions")
      .select("*")
      .eq("status", "issued")
      .eq("is_overdue", true)
      .order("due_date")
      .then(({ data }) => setOverdue(data ?? []));
  }, []);
  useEffect(load, [load]);
  useRealtime(["audit", "transactions"], load, "socket-reports", false);
  async function backup() {
    setBusy(true);
    try {
      const snapshot = jwtMode ? await libraryApi.backup() : await legacyBackup();
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `libflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast.success("Backup downloaded");
    } catch {
      toast.error("Backup failed");
    }
    setBusy(false);
  }
  async function legacyBackup() {
    const [books, members, transactions, fines, settings, announcements] = await Promise.all([
      getSupabase().from("books").select("*"),
      getSupabase().from("profiles").select("name,email,phone,roll_number,department"),
      getSupabase().from("transactions").select("*"),
      getSupabase().from("fines").select("*"),
      getSupabase().from("settings").select("*"),
      getSupabase().from("announcements").select("*"),
    ]);
    return {
      exported_at: new Date().toISOString(),
      books: books.data,
      members: members.data,
      transactions: transactions.data,
      fines: fines.data,
      settings: settings.data,
      announcements: announcements.data,
    };
  }
  return (
    <>
      <PageHeader
        title="Reports"
        right={
          (!jwtMode || role === "librarian") && (
            <button className="btn-primary" onClick={backup} disabled={busy}>
              {busy ? <Spinner /> : <Download className="h-4 w-4" />} Full backup (JSON)
            </button>
          )
        }
      />
      <div className="mb-4 flex gap-2">
        <button
          className={tab === "log" ? "btn-primary" : "btn-secondary"}
          onClick={() => setTab("log")}
        >
          Activity log
        </button>
        <button
          className={tab === "overdue" ? "btn-primary" : "btn-secondary"}
          onClick={() => setTab("overdue")}
        >
          Overdue
        </button>
      </div>
      {tab === "log" ? (
        !log ? (
          <SkeletonList />
        ) : !log.length ? (
          <Empty text="No activity yet" />
        ) : (
          <div className="space-y-2">
            {log.map((l) => (
              <div key={l.id} className="card-surface p-3 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{l.action}</span>
                  <span className="text-xs text-muted-foreground">{fmtDate(l.created_at)}</span>
                </div>
                {l.details && <p className="mt-1 text-xs text-muted-foreground">{l.details}</p>}
              </div>
            ))}
          </div>
        )
      ) : !overdue ? (
        <SkeletonList />
      ) : !overdue.length ? (
        <Empty text="Nothing overdue" />
      ) : (
        <div className="space-y-2">
          {overdue.map((t) => (
            <div
              key={t.id}
              className="card-surface flex flex-wrap justify-between gap-2 p-3 text-sm"
            >
              <div>
                <p className="font-medium">
                  {t.member_name}{" "}
                  <span className="text-xs text-muted-foreground">{t.roll_number ?? ""}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {t.book_title} · due {fmtDate(t.due_date)}
                </p>
              </div>
              <div className="text-right text-xs">
                <p className="text-primary">
                  {t.late_days}d · {rupee(t.fine_amount)}
                </p>
                {t.member_phone && (
                  <a href={`tel:${t.member_phone}`} className="text-gold">
                    {t.member_phone}
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
