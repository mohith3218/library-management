import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { apiResult, libraryApi } from "@/integrations/library-api";
import { Empty, ErrorBox, PageHeader, SkeletonList } from "@/lib/ui";
import { fmtDate, useRealtime } from "@/lib/ui-helpers";
export default function Notifications() {
  const [rows, setRows] = useState(null);
  const [loadError, setLoadError] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await apiResult(libraryApi.notifications());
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
  useRealtime(["notifications"], () => void load(), "notifs");
  async function markRead(ids) {
    if (!ids.length) return;
    const { error } = await apiResult(libraryApi.markRead(ids));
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
