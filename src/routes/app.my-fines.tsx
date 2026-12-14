import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Empty, PageHeader, SkeletonList, fmtDate, rupee, useRealtime } from "@/lib/ui";

interface Row { id: number; amount: number; paid: boolean; payment_mode: string | null; paid_at: string | null; transactions: { due_date: string; books: { title: string } | null } | null }

export default function MyFines() {
  const { userId } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase.from("fines").select("id,amount,paid,payment_mode,paid_at,transactions!inner(member_id,due_date,books(title))").eq("transactions.member_id", userId).order("id", { ascending: false });
    setRows((data ?? []) as unknown as Row[]);
  }, [userId]);
  useEffect(() => { void load(); }, [load]);
  useRealtime(["fines"], () => void load(), "myfines");
  const pending = (rows ?? []).filter((r) => !r.paid).reduce((s, r) => s + Number(r.amount), 0);
  return (
    <>
      <PageHeader title="My fines" subtitle={`Pending: ${rupee(pending)}`} />
      {!rows ? <SkeletonList /> : !rows.length ? <Empty text="No fines — great job!" /> : (
        <div className="space-y-2">{rows.map((f) => (
          <div key={f.id} className="card-surface flex items-center justify-between gap-3 p-4">
            <div><p className="font-medium">{f.transactions?.books?.title ?? "Book"}</p><p className="text-xs text-muted-foreground">Due was {fmtDate(f.transactions?.due_date ?? null)}</p></div>
            <div className="text-right"><p className="font-semibold">{rupee(f.amount)}</p>{f.paid ? <span className="badge text-success">Paid {fmtDate(f.paid_at)}</span> : <span className="badge text-gold">Pay at desk</span>}</div>
          </div>
        ))}</div>
      )}
    </>
  );
}
