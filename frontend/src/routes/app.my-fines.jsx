import { useCallback, useEffect, useState } from "react";
import { apiResult, libraryApi } from "@/integrations/library-api";
import { Empty, ErrorBox, PageHeader, SkeletonList } from "@/lib/ui";
import { fmtDate, rupee, useRealtime } from "@/lib/ui-helpers";
export default function MyFines() {
  const [rows, setRows] = useState(null);
  const [loadError, setLoadError] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await apiResult(libraryApi.myFines());
    if (error) {
      setLoadError(error.message);
      return;
    }
    setLoadError("");
    setRows(data ?? []);
  }, []);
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
