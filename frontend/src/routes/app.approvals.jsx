import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { jwtAuth } from "@/integrations/jwt-auth";
import { apiResult, libraryApi } from "@/integrations/library-api";
import { useAuth } from "@/lib/auth-context";
import { Empty, ErrorBox, PageHeader, SkeletonList } from "@/lib/ui";
import { fmtDate, useRealtime } from "@/lib/ui-helpers";
export default function Approvals() {
  const { role } = useAuth();
  const [rows, setRows] = useState(null);
  const [loadError, setLoadError] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await apiResult(libraryApi.approvals());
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
  useRealtime(["approvals"], load, "socket-approvals");
  async function act(p, ok) {
    const { error } = await apiResult(jwtAuth.review(p.id, ok));
    if (error) return toast.error(error.message);
    toast.success(ok ? "Approved" : "Rejected");
    void load();
  }
  if (role !== "librarian") return <Empty text="Only the Chief Librarian can view approvals." />;
  return (
    <>
      <PageHeader title="Approvals" subtitle="Pending co-librarian requests" />
      {loadError ? (
        <ErrorBox text={loadError} onRetry={load} />
      ) : !rows ? (
        <SkeletonList />
      ) : !rows.length ? (
        <Empty text="No pending requests" />
      ) : (
        <div className="space-y-2">
          {rows.map((p) => (
            <div
              key={p.id}
              className="card-surface flex flex-wrap items-center justify-between gap-3 p-4"
            >
              <div>
                <p className="font-medium">{p.name}</p>
                <p className="text-xs text-muted-foreground">
                  {p.email} · {p.phone ?? "—"} · requested {fmtDate(p.created_at)}
                </p>
              </div>
              <div className="flex gap-2">
                <button className="btn-primary text-xs" onClick={() => act(p, true)}>
                  Accept
                </button>
                <button className="btn-secondary text-xs" onClick={() => act(p, false)}>
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
