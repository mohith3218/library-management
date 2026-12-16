import { useEffect, useState } from "react";
import { apiResult, libraryApi } from "@/integrations/library-api";

export function BookCover({ book, className }) {
  const [preview, setPreview] = useState(null);
  const [failed, setFailed] = useState(null);
  const { id, coverAssetId } = book;
  useEffect(() => {
    if (!coverAssetId) return;
    let live = true;
    let url;
    void apiResult(libraryApi.bookCover(id)).then(({ data, error }) => {
      if (!live) return;
      if (!data || error) {
        setFailed(coverAssetId);
        return;
      }
      url = URL.createObjectURL(data);
      setPreview({ id: coverAssetId, url });
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, coverAssetId]);

  if (!coverAssetId) return null;
  if (failed === coverAssetId)
    return <span className="text-xs text-muted-foreground">Cover unavailable</span>;
  if (preview?.id !== coverAssetId)
    return (
      <span role="status" className="sr-only">
        Loading book cover
      </span>
    );
  return (
    <img src={preview.url} alt={`Cover of ${book.title}`} className={className} loading="lazy" />
  );
}

const supportedTypes = ["image/jpeg", "image/png", "image/webp"];

export function BookCoverEditor({ book, onChange }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function select(event) {
    const chosen = event.target.files?.[0];
    setError("");
    setFile(null);
    if (!chosen) return;
    if (!supportedTypes.includes(chosen.type) || chosen.size > 2 * 1024 * 1024) {
      setError("Choose a JPEG, PNG, or WebP image of at most 2 MiB.");
      return;
    }
    setFile(chosen);
    event.target.value = "";
  }

  async function save(removing) {
    setBusy(true);
    setError("");
    try {
      const result = await apiResult(
        removing ? libraryApi.removeBookCover(book.id) : libraryApi.uploadBookCover(book.id, file),
      );
      if (result.error) {
        setError(result.error.message);
      } else {
        setFile(null);
        onChange(removing ? null : result.data.coverAssetId);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-4 space-y-2 border-t border-border pt-3">
      {file && preview?.file === file ? (
        <img
          src={preview.url}
          alt="Selected book cover preview"
          className="h-24 w-16 rounded object-cover"
        />
      ) : (
        <BookCover book={book} className="h-24 w-16 rounded object-cover" />
      )}
      <label className="block text-sm">
        Book cover
        <input
          type="file"
          className="input-field mt-1"
          accept={supportedTypes.join(",")}
          disabled={busy}
          onChange={select}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-secondary"
          disabled={busy || !file}
          onClick={() => void save(false)}
        >
          {book.coverAssetId ? "Replace cover" : "Upload cover"}
        </button>
        {book.coverAssetId && (
          <button
            type="button"
            className="btn-secondary"
            disabled={busy}
            onClick={() => void save(true)}
          >
            Remove cover
          </button>
        )}
      </div>
      {busy && (
        <p role="status" className="text-xs text-muted-foreground">
          Saving cover…
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-primary">
          {error}
        </p>
      )}
    </section>
  );
}
