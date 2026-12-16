import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/integrations/supabase/client";
import { jwtMode } from "@/integrations/jwt-auth";
import { apiResult, libraryApi } from "@/integrations/library-api";
import { useAuth } from "@/lib/auth-context";
import { Empty, ErrorBox, PageHeader, SkeletonList, fmtDate, rupee, useRealtime } from "@/lib/ui";
export default function MyFines() {
  const { userId } = useAuth();
  const [rows, setRows] = useState(null);
  const [loadError, setLoadError] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await (jwtMode
      ? apiResult(libraryApi.myFines())
      : getSupabase()
          .from("fines")
          .select(
            "id,amount,paid,payment_mode,paid_at,transactions!inner(member_id,due_date,books(title))",
          )
          .eq("transactions.member_id", userId)
          .order("id", { ascending: false }));
    if (error) {
      setLoadError(error.message);
      return;
    }
    setLoadError("");
    setRows(data ?? []);
  }, [userId]);
  useEffect(() => {
    void load();
  }, [load]);
  useRealtime(["fines"], () => void load(), "myfines");
  const pending = (rows ?? []).filter((r) => !r.paid).reduce((s, r) => s + Number(r.amount), 0);
  return (
    <>
      <PageHeader title="My fines" subtitle={`Pending: ${rupee(pending)}`} />
      {loadError ? (
        <ErrorBox text={loadError} onRetry={load} />
      ) : !rows ? (
        <SkeletonList />
      ) : !rows.length ? (
        <Empty text="No fines — great job!" />
      ) : (
        <div className="space-y-2">
          {rows.map((f) => (
            <div key={f.id} className="card-surface flex items-center justify-between gap-3 p-4">
              <div>
                <p className="font-medium">{f.transactions?.books?.title ?? "Book"}</p>
                <p className="text-xs text-muted-foreground">
                  Due was {fmtDate(f.transactions?.due_date ?? null)}
                </p>
              </div>
              <div className="text-right">
                <p className="font-semibold">{rupee(f.amount)}</p>
                {f.paid ? (
                  <span className="badge text-success">Paid {fmtDate(f.paid_at)}</span>
                ) : (
                  <span className="badge text-gold">Pay at desk</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
