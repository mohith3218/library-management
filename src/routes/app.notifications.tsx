import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import type { AppNotification } from "@/lib/types";
import { Empty, PageHeader, SkeletonList, fmtDate, useRealtime } from "@/lib/ui";

export default function Notifications() {
  const { userId } = useAuth();
  const [rows, setRows] = useState<AppNotification[] | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase.from("notifications").select("*").or(`user_id.eq.${userId},user_id.is.null`).order("created_at", { ascending: false }).limit(100);
    setRows((data ?? []) as AppNotification[]);
  }, [userId]);
  useEffect(() => { void load(); }, [load]);
  useRealtime(["notifications"], () => void load(), "notifs");

  async function markRead(ids: number[]) {
    if (!ids.length) return;
    const { error } = await supabase.from("notifications").update({ read: true }).in("id", ids);
    if (error) return toast.error(error.message);
    void load();
  }
  const unread = (rows ?? []).filter((n) => !n.read).map((n) => n.id);

  return (
    <>
      <PageHeader title="Notifications" right={unread.length > 0 && <button className="btn-secondary text-xs" onClick={() => markRead(unread)}>Mark all read</button>} />
      {!rows ? <SkeletonList /> : !rows.length ? <Empty text="No notifications" /> : (
        <div className="space-y-2">{rows.map((n) => (
          <button key={n.id} onClick={() => !n.read && markRead([n.id])} className={`card-surface block w-full p-4 text-left ${n.read ? "opacity-60" : "border-primary/40"}`}>
            <div className="flex justify-between gap-2"><p className="font-medium">{!n.read && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-primary" />}{n.title}</p><span className="text-xs text-muted-foreground">{fmtDate(n.created_at)}</span></div>
            <p className="mt-1 text-sm text-muted-foreground">{n.message}</p>
          </button>
        ))}</div>
      )}
    </>
  );
}
