import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { getSupabase } from "@/integrations/supabase/client";
import { jwtMode } from "@/integrations/jwt-auth";
import { apiResult, libraryApi } from "@/integrations/library-api";
import {
  Empty,
  ErrorBox,
  PageHeader,
  SkeletonList,
  fmtDate,
  rupee,
  today,
  useDebounced,
  useRealtime,
} from "@/lib/ui";
export default function Returns() {
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(null);
  const load = useCallback(async () => {
    if (jwtMode) {
      const { data, error } = await apiResult(libraryApi.activeLoans(dq.trim()));
      if (error) {
        setErr(error.message);
        return;
      }
      setErr("");
      setRows(data ?? []);
      return;
    }
    let query = getSupabase()
      .from("v_transactions")
      .select("*")
      .eq("status", "issued")
      .order("due_date")
      .limit(100);
    if (dq.trim()) {
      const s = dq.trim().replace(/[,()]/g, " ");
      query = query.or(`member_name.ilike.%${s}%,roll_number.ilike.%${s}%,book_title.ilike.%${s}%`);
    }
    const { data, error } = await query;
    if (error) {
      setErr(error.message);
      return;
    }
    setErr("");
    setRows(data ?? []);
  }, [dq]);
  useEffect(() => {
    void load();
  }, [load]);
  useRealtime(["transactions"], () => void load(), "returns");
  async function ret(t) {
    setBusy(t.id);
    const { data, error } = await (jwtMode
      ? apiResult(libraryApi.returnLoan(t.id).then(({ fine }) => fine))
      : getSupabase().rpc("return_book", { p_tx: t.id, p_return: today() }));
    setBusy(null);
    if (error) return toast.error(error.message);
    const fine = typeof data === "number" ? data : t.fine_amount;
    toast.success(fine > 0 ? `Returned. Fine charged: ${rupee(fine)}` : "Returned. No fine.");
    void load();
  }
  async function renew(t) {
    setBusy(t.id);
    const { error } = await (jwtMode
      ? apiResult(libraryApi.renew(t.id))
      : getSupabase().rpc("renew_book", { p_tx: t.id }));
    setBusy(null);
    if (error) return toast.error(error.message);
    toast.success("Renewed");
    void load();
  }
  return (
    <>
      <PageHeader title="Return / Renew" />
      <input
        className="input-field mb-4"
        placeholder="Search member, roll number or title"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {err ? (
        <ErrorBox text={err} onRetry={load} />
      ) : !rows ? (
        <SkeletonList />
      ) : !rows.length ? (
        <Empty text="No active loans" />
      ) : (
        <div className="space-y-2">
          {rows.map((t) => (
            <div
              key={t.id}
              className={`card-surface p-4 ${t.is_overdue ? "border-primary/60" : ""}`}
            >
              <div className="flex flex-wrap justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium">{t.book_title}</p>
                  <p className="text-xs text-muted-foreground">
                    {t.member_name}
                    {t.roll_number ? ` · ${t.roll_number}` : ""} · issued {fmtDate(t.issue_date)} ·
                    renewed {t.renew_count}×
                  </p>
                </div>
                <div className="text-right text-xs">
                  <p>Due {fmtDate(t.due_date)}</p>
                  {t.is_overdue && (
                    <p className="text-primary">
                      {t.late_days} days late · {rupee(t.fine_amount)}
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <button
                  className="btn-primary text-xs"
                  disabled={busy === t.id}
                  onClick={() => ret(t)}
                >
                  Return
                </button>
                <button
                  className="btn-secondary text-xs"
                  disabled={busy === t.id}
                  onClick={() => renew(t)}
                >
                  Renew
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
