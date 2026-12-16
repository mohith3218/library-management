import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { getSupabase } from "@/integrations/supabase/client";
import { jwtMode } from "@/integrations/jwt-auth";
import { apiResult, libraryApi } from "@/integrations/library-api";
import { BookCover, BookCoverEditor } from "@/components/book-cover";
import { isStaffRole, useAuth } from "@/lib/auth-context";
import {
  Confirm,
  Empty,
  ErrorBox,
  Modal,
  PageHeader,
  SkeletonList,
  Spinner,
  errText,
  useDebounced,
  useRealtime,
} from "@/lib/ui";
const PAGE = 20;
export default function Books() {
  const { role } = useAuth();
  const staff = isStaffRole(role);
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState(null);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (jwtMode) {
      const { data, error } = await apiResult(libraryApi.books(dq.trim(), page, PAGE));
      if (!data) {
        setErr(error?.message ?? "Unable to load books.");
        return;
      }
      setErr("");
      setRows(data.results);
      setTotal(data.total);
      return;
    }
    let query = getSupabase()
      .from("books")
      .select("*", { count: "exact" })
      .order("title")
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (dq.trim()) {
      const s = dq.trim().replace(/[,()]/g, " ");
      query = query.or(`title.ilike.%${s}%,author.ilike.%${s}%,category.ilike.%${s}%`);
    }
    const { data, error, count } = await query;
    if (error) {
      setErr(error.message);
      return;
    }
    setErr("");
    setRows(data ?? []);
    setTotal(count ?? 0);
  }, [dq, page]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    setPage(0);
  }, [dq]);
  useRealtime(["books"], () => void load(), "books");
  async function save(e) {
    e.preventDefault();
    if (!edit) return;
    const title = (edit.title ?? "").trim(),
      author = (edit.author ?? "").trim();
    const copies = Number(edit.total_copies);
    if (!title || !author) return toast.error("Title and author are required");
    if (!Number.isInteger(copies) || copies < 1) return toast.error("Copies must be at least 1");
    setBusy(true);
    try {
      if (jwtMode) {
        const { error } = await apiResult(
          libraryApi.saveBook(
            { title, author, category: edit.category || null, totalCopies: copies },
            edit.id,
          ),
        );
        if (error) throw error;
        toast.success(edit.id ? "Book updated" : "Book added");
      } else if (edit.id) {
        const { error } = await getSupabase()
          .from("books")
          .update({ title, author, category: edit.category || null, total_copies: copies })
          .eq("id", edit.id);
        if (error) throw error;
        toast.success("Book updated");
      } else {
        const { error } = await getSupabase()
          .from("books")
          .insert({
            title,
            author,
            category: edit.category || null,
            total_copies: copies,
            available_copies: copies,
          });
        if (error) throw error;
        toast.success("Book added");
      }
      setEdit(null);
      void load();
    } catch (e) {
      toast.error(errText(e));
    }
    setBusy(false);
  }
  async function remove() {
    if (!del) return;
    setBusy(true);
    const { error } = await (jwtMode
      ? apiResult(libraryApi.archiveBook(del.id))
      : getSupabase().from("books").delete().eq("id", del.id));
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Book deleted");
    setDel(null);
    void load();
  }
  return (
    <>
      <PageHeader
        title="Books"
        subtitle={`${total} titles`}
        right={
          staff && (
            <button className="btn-primary" onClick={() => setEdit({ total_copies: 1 })}>
              <Plus className="h-4 w-4" /> Add book
            </button>
          )
        }
      />
      <input
        className="input-field mb-4"
        placeholder="Search title, author or category"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {err ? (
        <ErrorBox text={err} onRetry={load} />
      ) : !rows ? (
        <SkeletonList />
      ) : !rows.length ? (
        <Empty text="No books found" />
      ) : (
        <div className="space-y-2">
          {rows.map((b) => (
            <div key={b.id} className="card-surface flex items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 items-center gap-3">
                {jwtMode && (
                  <BookCover book={b} className="h-14 w-10 shrink-0 rounded object-cover" />
                )}
                <div className="min-w-0">
                  <p className="truncate font-medium">{b.title}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {b.author}
                    {b.category ? ` · ${b.category}` : ""}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span
                  className={`badge ${b.available_copies > 0 ? "text-success" : "text-primary"}`}
                >
                  {b.available_copies}/{b.total_copies}
                </span>
                {staff && (
                  <>
                    <button
                      aria-label="Edit"
                      className="rounded-lg p-1.5 hover:bg-secondary"
                      onClick={() => setEdit(b)}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      aria-label="Delete"
                      className="rounded-lg p-1.5 hover:bg-secondary"
                      onClick={() => setDel(b)}
                    >
                      <Trash2 className="h-4 w-4 text-primary" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
          <div className="flex items-center justify-between pt-2 text-sm">
            <button
              className="btn-secondary"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>
            <span className="text-muted-foreground">
              Page {page + 1} of {Math.max(1, Math.ceil(total / PAGE))}
            </span>
            <button
              className="btn-secondary"
              disabled={(page + 1) * PAGE >= total}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}
      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.id ? "Edit book" : "Add book"}
      >
        <form onSubmit={save} className="space-y-3">
          <div>
            <label className="label-text">Title</label>
            <input
              className="input-field"
              value={edit?.title ?? ""}
              onChange={(e) => setEdit({ ...edit, title: e.target.value })}
            />
          </div>
          <div>
            <label className="label-text">Author</label>
            <input
              className="input-field"
              value={edit?.author ?? ""}
              onChange={(e) => setEdit({ ...edit, author: e.target.value })}
            />
          </div>
          <div>
            <label className="label-text">Category</label>
            <input
              className="input-field"
              value={edit?.category ?? ""}
              onChange={(e) => setEdit({ ...edit, category: e.target.value })}
            />
          </div>
          <div>
            <label className="label-text">Total copies</label>
            <input
              type="number"
              min={1}
              className="input-field"
              value={edit?.total_copies ?? 1}
              onChange={(e) => setEdit({ ...edit, total_copies: Number(e.target.value) })}
            />
          </div>
          <button className="btn-primary w-full" disabled={busy}>
            {busy && <Spinner />} Save
          </button>
        </form>
        {jwtMode && edit?.id && (
          <BookCoverEditor
            key={edit.id}
            book={edit}
            onChange={(coverAssetId) => {
              setEdit((current) =>
                current?.id === edit.id ? { ...current, coverAssetId } : current,
              );
              void load();
            }}
          />
        )}
      </Modal>
      <Confirm
        open={!!del}
        onClose={() => setDel(null)}
        title="Delete book"
        message={`Delete "${del?.title}"? This cannot be undone.`}
        onConfirm={remove}
        busy={busy}
        confirmText="Delete"
      />
    </>
  );
}
