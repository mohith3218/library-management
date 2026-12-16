import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { getSupabase } from "@/integrations/supabase/client";
import { jwtMode } from "@/integrations/jwt-auth";
import { apiResult, libraryApi } from "@/integrations/library-api";
import { useAuth } from "@/lib/auth-context";
import { Empty, ErrorBox, PageHeader, SkeletonList, fmtDate, useRealtime } from "@/lib/ui";
export default function Notifications() {
  const { userId } = useAuth();
  const [rows, setRows] = useState(null);
  const [loadError, setLoadError] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await (jwtMode
      ? apiResult(libraryApi.notifications())
      : getSupabase()
          .from("notifications")
          .select("*")
          .or(`user_id.eq.${userId},user_id.is.null`)
          .order("created_at", { ascending: false })
          .limit(100));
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
  useRealtime(["notifications"], () => void load(), "notifs");
  async function markRead(ids) {
    if (!ids.length) return;
    const { error } = await (jwtMode
      ? apiResult(libraryApi.markRead(ids))
      : getSupabase().from("notifications").update({ read: true }).in("id", ids));
    if (error) return toast.error(error.message);
    void load();
  }
  const unread = (rows ?? []).filter((n) => !n.read).map((n) => n.id);
  return (
    <>
      <PageHeader
        title="Notifications"
        right={
          unread.length > 0 && (
            <button className="btn-secondary text-xs" onClick={() => markRead(unread)}>
              Mark all read
            </button>
          )
        }
      />
      {loadError ? (
        <ErrorBox text={loadError} onRetry={load} />
      ) : !rows ? (
        <SkeletonList />
      ) : !rows.length ? (
        <Empty text="No notifications" />
      ) : (
        <div className="space-y-2">
          {rows.map((n) => (
            <button
              key={n.id}
              onClick={() => !n.read && markRead([n.id])}
              className={`card-surface block w-full p-4 text-left ${n.read ? "opacity-60" : "border-primary/40"}`}
            >
              <div className="flex justify-between gap-2">
                <p className="font-medium">
                  {!n.read && (
                    <span className="mr-2 inline-block h-2 w-2 rounded-full bg-primary" />
                  )}
                  {n.title}
                </p>
                <span className="text-xs text-muted-foreground">{fmtDate(n.created_at)}</span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{n.message}</p>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
