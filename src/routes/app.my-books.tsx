import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import type { VTransaction } from "@/lib/types";
import { Empty, PageHeader, SkeletonList, fmtDate, rupee, useRealtime } from "@/lib/ui";

export default function MyBooks() {
  const { userId } = useAuth();
  const [rows, setRows] = useState<VTransaction[] | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase.from("v_transactions").select("*").eq("member_id", userId).order("issue_date", { ascending: false });
    setRows((data ?? []) as VTransaction[]);
  }, [userId]);
  useEffect(() => { void load(); }, [load]);
  useRealtime(["transactions"], () => void load(), "mybooks");
  return (
    <>
      <PageHeader title="My books" />
      {!rows ? <SkeletonList /> : !rows.length ? <Empty text="No loans yet" /> : (
        <div className="space-y-2">{rows.map((t) => (
          <div key={t.id} className={`card-surface flex justify-between gap-3 p-4 ${t.is_overdue ? "border-primary/60" : ""}`}>
            <div className="min-w-0"><p className="truncate font-medium">{t.book_title}</p><p className="text-xs text-muted-foreground">{t.book_author} · issued {fmtDate(t.issue_date)}</p></div>
            <div className="shrink-0 text-right text-xs">
              {t.status === "returned" ? <span className="badge text-success">Returned {fmtDate(t.return_date)}</span> : <>
                <p>Due {fmtDate(t.due_date)}</p>
                {t.is_overdue && <p className="text-primary">{t.late_days}d late · {rupee(t.fine_amount)}</p>}
              </>}
            </div>
          </div>
        ))}</div>
      )}
    </>
  );
}
