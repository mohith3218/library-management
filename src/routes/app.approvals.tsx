import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import type { Profile } from "@/lib/types";
import { Empty, PageHeader, SkeletonList, fmtDate } from "@/lib/ui";

export default function Approvals() {
  const { role } = useAuth();
  const [rows, setRows] = useState<Profile[] | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase.from("profiles").select("*").eq("status", "pending").order("created_at");
    setRows((data ?? []) as Profile[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function act(p: Profile, ok: boolean) {
    const { error } = await supabase.rpc(ok ? "approve_librarian" : "reject_librarian", { p_user: p.id });
    if (error) return toast.error(error.message);
    toast.success(ok ? "Approved" : "Rejected"); void load();
  }

  if (role !== "librarian") return <Empty text="Only the Chief Librarian can view approvals." />;
  return (
    <>
      <PageHeader title="Approvals" subtitle="Pending co-librarian requests" />
      {!rows ? <SkeletonList /> : !rows.length ? <Empty text="No pending requests" /> : (
        <div className="space-y-2">
          {rows.map((p) => (
            <div key={p.id} className="card-surface flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-medium">{p.name}</p>
                <p className="text-xs text-muted-foreground">{p.email} · {p.phone ?? "—"} · requested {fmtDate(p.created_at)}</p>
              </div>
              <div className="flex gap-2">
                <button className="btn-primary text-xs" onClick={() => act(p, true)}>Accept</button>
                <button className="btn-secondary text-xs" onClick={() => act(p, false)}>Reject</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
