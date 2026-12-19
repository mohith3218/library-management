import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { apiResult, libraryApi } from "@/integrations/library-api";
import { Confirm, ErrorBox, SkeletonList } from "@/lib/ui";
import { useRealtime } from "@/lib/ui-helpers";
export function AcademicCategories() {
  const [rows, setRows] = useState();
  const [edit, setEdit] = useState({ name: "" });
  const [remove, setRemove] = useState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const result = await apiResult(libraryApi.academics());
    if (result.error) setError(result.error.message);
    else {
      setRows(result.data?.categories ?? []);
      setError("");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useRealtime(["academics"], load, "socket-academics");
  async function save(e) {
    e.preventDefault();
    if (!edit.name.trim()) return;
    setBusy(true);
    const result = await apiResult(libraryApi.saveCategory(edit.name.trim(), edit.id));
    setBusy(false);
    if (result.error) toast.error(result.error.message);
    else {
      setEdit({ name: "" });
      void load();
    }
  }
  async function removeCategory() {
    if (!remove) return;
    setBusy(true);
    const result = await apiResult(libraryApi.removeCategory(remove.id));
    setBusy(false);
    if (result.error) toast.error(result.error.message);
    else {
      setRemove(undefined);
      setEdit({ name: "" });
      void load();
    }
  }
  return (
    <section className="card-surface space-y-3 p-5">
      <h2 className="font-semibold">Academic categories</h2>
      <form className="flex flex-wrap gap-2" onSubmit={save}>
        <input
          className="input-field flex-1"
          aria-label="Category name"
          required
          maxLength={160}
          value={edit.name}
          onChange={(e) => setEdit({ ...edit, name: e.target.value })}
        />
        <button className="btn-primary" disabled={busy}>
          {edit.id ? "Save category" : "Add category"}
        </button>
        {edit.id && (
          <button className="btn-secondary" type="button" onClick={() => setEdit({ name: "" })}>
            Cancel
          </button>
        )}
      </form>
      {error ? (
        <ErrorBox text={error} onRetry={load} />
      ) : !rows ? (
        <SkeletonList rows={2} />
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li className="flex items-center justify-between gap-2" key={row.id}>
              <span>{row.name}</span>
              <div className="flex gap-2">
                <button
                  className="btn-secondary text-xs"
                  type="button"
                  onClick={() => setEdit(row)}
                >
                  Edit
                </button>
                <button
                  className="btn-secondary text-xs"
                  type="button"
                  onClick={() => setRemove(row)}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Confirm
        open={!!remove}
        onClose={() => setRemove(undefined)}
        title="Delete category?"
        message={remove?.name ?? ""}
        onConfirm={removeCategory}
        busy={busy}
        confirmText="Delete"
      />
    </section>
  );
}
